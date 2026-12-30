from time import sleep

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


def test_roles_and_revocation(tmp_path, monkeypatch):
    monkeypatch.setenv("SMART_HOME_DEMO", "1")
    path = tmp_path / "roles.db"
    with TestClient(create_app(path)) as client:
        login = "/api/session"
        assert client.get(login).json()["required"]
        assert client.get("/api/users").status_code == 401
        assert (
            client.post(
                login, json={"password": "HavenHome@26", "username": "resident"}
            ).json()["role"]
            == "resident"
        )
        assert client.put(URL, json={}).status_code == 403
        assert client.get("/api/users").status_code == 403
        assert client.post("/api/users", json={}).status_code == 403
        assert client.get("/api/home").is_success
        assert (
            client.post(
                login, json={"username": "admin", "password": "HavenAdmin@26"}
            ).json()["role"]
            == "admin"
        )
        member = {"username": "lin", "password": "night-lamp-42"}
        assert client.post("/api/users", json=member).is_success
        assert client.post("/api/users", json=member).status_code == 409
        assert "password" not in client.get("/api/users").text
        assert (
            client.put("/api/users/admin", json={"enabled": False}).status_code == 403
        )
    with TestClient(create_app(path)) as client:
        assert client.post(login, json=member).is_success
        cookie = client.cookies.get("haven")
        client.cookies.clear()
        assert client.post(login, json={"password": "HavenAdmin@26"}).is_success
        assert client.put("/api/users/lin", json={"enabled": False}).is_success
        client.cookies.clear()
        client.cookies.set("haven", cookie)
        assert client.get("/api/home").status_code == 401
        assert client.post(login, json=member).status_code == 401


def test_demo_passwords_do_not_work_in_household_mode(tmp_path, monkeypatch):
    monkeypatch.setenv("SMART_HOME_PASSWORD", "household-only")
    with TestClient(create_app(tmp_path / "secure.db")) as client:
        assert not client.get("/api/session").json()["demo"]
        for name, password in [
            ("admin", "HavenAdmin@26"),
            ("resident", "HavenHome@26"),
        ]:
            assert (
                client.post(
                    "/api/session", json={"username": name, "password": password}
                ).status_code
                == 401
            )


def test_resident_cannot_simulate_or_read_the_system_log(tmp_path, monkeypatch):
    monkeypatch.setenv("SMART_HOME_DEMO", "1")
    with TestClient(create_app(tmp_path / "guards.db")) as client:
        login = {"username": "resident", "password": "HavenHome@26"}
        assert client.post("/api/session", json=login).is_success
        assert client.get("/api/home").json()["activity"] == []
        assert client.get("/api/devices/lamp-7/history").status_code == 403
        assert client.post("/api/ai/logs/summary", json={}).status_code == 403
        assert client.post("/api/climate/bath/shower").status_code == 403
        assert (
            client.put("/api/climate/bath", json={"offline": True}).status_code == 403
        )
        assert client.put("/api/climate/bath", json={"humidityTarget": 53}).is_success


def test_activity_attributes_resident_commands_after_restart(tmp_path, monkeypatch):
    monkeypatch.setenv("SMART_HOME_PASSWORD", "test-only-password")
    monkeypatch.setenv("SMART_HOME_SIMULATOR_DELAY_SECONDS", "1")
    db = tmp_path / "attribution.db"
    login = "/api/session"
    owner = {"password": "test-only-password"}
    resident = {"username": "lin", "password": "night-lamp-42"}
    with TestClient(create_app(db, command_timeout_seconds=0.3)) as client:
        assert client.post(login, json=owner).is_success
        assert client.post("/api/users", json=resident).is_success
        assert client.post(login, json=resident).is_success
        assert (
            client.post(
                "/api/devices/lamp-7/commands",
                json={"requestId": "from-lin", "capability": "power", "value": True},
            ).status_code
            == 202
        )
        assert client.get("/api/home").json()["activity"] == []

    with TestClient(create_app(db)) as client:
        assert client.post(login, json=owner).is_success
        for _ in range(50):
            events = client.get("/api/devices/lamp-7/history").json()
            if entry := next(
                (e for e in events if e.get("requestId") == "from-lin"), None
            ):
                assert entry["actor"] == "lin"
                assert entry["status"] == "timed_out"
                break
            sleep(0.02)
        else:
            pytest.fail("Pending command did not settle after restart")
