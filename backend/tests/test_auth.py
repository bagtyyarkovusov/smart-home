import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import create_app

URL = "/api/layouts/week-13/pascal"


def test_protected_http_and_websocket(tmp_path, monkeypatch):
    monkeypatch.setenv("SMART_HOME_PASSWORD", "test-only-password")
    with TestClient(create_app(tmp_path / "test.db")) as client:
        assert client.get("/health").status_code == 200
        assert client.get(URL).status_code == 401
        with pytest.raises(WebSocketDisconnect), client.websocket_connect("/api/ws"):
            pass
        login = "/api/session"
        assert client.post(login, json={"password": "bad"}).status_code == 401
        assert client.post(login, json={"password": "test-only-password"}).is_success
        assert client.get(URL).status_code == 404
        with client.websocket_connect("/api/ws") as socket:
            assert socket.receive_json()["type"] == "snapshot"
        old = client.cookies.get("haven")
        assert client.delete(login).is_success
        client.cookies.set("haven", old)
        assert client.get(URL).status_code == 401


def test_sample_cannot_replace_saved_work_and_stale_save_is_rejected(tmp_path):
    nodes = {
        "site": {"id": "site", "type": "site", "children": ["building"]},
        "building": {
            "id": "building",
            "type": "building",
            "parentId": "site",
            "children": ["level"],
        },
        "level": {
            "id": "level",
            "type": "level",
            "parentId": "building",
            "children": [],
        },
    }
    body = {
        "version": 1,
        "id": "week-13",
        "bindings": {},
        "scene": {"rootNodeIds": ["site"], "nodes": nodes},
    }
    with TestClient(create_app(tmp_path / "test.db")) as client:
        sample = {"If-None-Match": "*"}
        first = client.put(URL, json=body, headers=sample)
        assert first.is_success, first.text
        edit = {"If-Match": first.headers["etag"]}
        nodes["level"]["name"] = "Mine"
        assert client.put(URL, json=body, headers=edit).is_success
        nodes["level"]["name"] = "Stale"
        for headers in (sample, edit):
            assert client.put(URL, json=body, headers=headers).status_code == 412
        assert client.get(URL).json()["scene"]["nodes"]["level"]["name"] == "Mine"


def test_resident_accounts_and_shared_controls(tmp_path, monkeypatch):
    monkeypatch.setenv("SMART_HOME_PASSWORD", "owner-test-password")
    path = tmp_path / "home.db"
    app = create_app(path)
    admin = {"username": "admin", "password": "owner-test-password"}
    resident = {"username": "alex", "password": "first-test-pass"}
    scene = {
        "id": "AlexReading",
        "name": "读书",
        "english": "Books",
        "room": "living",
        "actions": [{"deviceId": "lamp-7", "capability": "power", "value": True}],
    }
    with TestClient(app) as client:

        def login(credentials):
            client.cookies.clear()
            return client.post("/api/session", json=credentials)

        assert login(admin).is_success
        assert client.post("/api/residents", json=resident).is_success
        assert client.post("/api/residents", json=resident).status_code == 409
        assert client.post("/api/residents", json=admin).status_code == 409
        owner = client.cookies.get("haven")
        assert login(resident).json()["role"] == "user"
        assert client.get("/api/residents").status_code == 403
        assert client.put(URL, json={}).status_code == 403
        assert (
            client.post("/api/residents/alex", json={"enabled": False}).status_code
            == 403
        )
        assert client.put("/api/scenes/AlexReading", json=scene).is_success
        assert client.post(
            "/api/scenes/AlexReading/run", json={"deviceIds": []}
        ).is_success
        assert client.get("/api/home").json()["activity"] == []
        with client.websocket_connect("/api/ws?devices=all") as socket:
            socket.receive_json()
            command = {
                "requestId": "alex-opening",
                "capability": "opening",
                "value": 10,
            }
            assert (
                client.post(
                    "/api/devices/shade-living/commands", json=command
                ).status_code
                == 202
            )
            assert socket.receive_json()["state"]["value"] == 10
        token = client.cookies.get("haven")
        client.cookies.clear()
        client.cookies.set("haven", owner)
        home = client.get("/api/home").json()
        assert home["devices"]["shade-living"]["states"][0]["value"] == 10
        change = next(
            e for e in home["activity"] if e.get("requestId") == "alex-opening"
        )
        assert change["actor"] == "alex" and change["room"] == "living"
        assert all(item["id"] != "AlexReading" for item in home["scenes"])
        assert client.post("/api/scenes/AlexReading/run", json={}).status_code == 404
        assert any(event["actor"] == "alex" for event in home["activity"])
        endpoint = "/api/residents/alex"
        assert client.post(endpoint, json={"password": "reset-test-pass"}).is_success
        client.cookies.clear()
        client.cookies.set("haven", token)
        assert client.get("/api/home").status_code == 401
        assert login(resident).status_code == 401
        resident["password"] = "reset-test-pass"
        assert login(resident).is_success
        token = client.cookies.get("haven")
        client.cookies.clear()
        client.cookies.set("haven", owner)
        assert client.post(endpoint, json={"enabled": False}).is_success
        client.cookies.clear()
        client.cookies.set("haven", token)
        assert client.get("/api/session").json()["authenticated"] is False
        assert login(resident).status_code == 401
        assert login(admin).is_success
        assert client.post(endpoint, json={"enabled": True}).is_success
    with TestClient(create_app(path)) as client:
        assert login(resident).is_success
        assert any(
            item["id"] == "AlexReading"
            for item in client.get("/api/home").json()["scenes"]
        )
