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
