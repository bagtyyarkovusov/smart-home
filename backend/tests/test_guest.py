from time import sleep
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import create_app


def sign_in(client, credentials):
    client.cookies.clear()
    response = client.post("/api/session", json=credentials)
    assert response.is_success, response.text
    return response.json()


def grant(client, **overrides):
    response = client.post(
        "/api/guests",
        json={
            "label": "Weekend visitor",
            "minutes": 30,
            "rooms": [],
            "devices": ["lamp-7"],
            "actions": ["control", "history"],
        }
        | overrides,
    )
    assert response.status_code == 201, response.text
    result = response.json()
    return result["grant"], result["credentials"]


def test_guest_state_control_and_command_history_are_scoped(tmp_path, monkeypatch):
    monkeypatch.setenv("SMART_HOME_PASSWORD", "household-password")
    with TestClient(create_app(tmp_path / "guest.db")) as client:
        admin = {"password": "household-password"}
        sign_in(client, admin)
        details, credentials = grant(client)
        command = {"capability": "power", "value": True, "requestId": "owner-command"}
        assert client.post("/api/devices/lamp-7/commands", json=command).is_success
        assert credentials["password"] not in client.get("/api/guests").text
        assert details["status"] == "active"

        assert sign_in(client, credentials)["role"] == "guest"
        home = client.get("/api/home").json()
        assert list(home["devices"]) == ["lamp-7"]
        assert home["layout"] == [{"room": "living", "deviceIds": ["lamp-7"]}]
        assert home["scenes"] == [] and home["activity"] == [] and home["climate"] == {}
        for endpoint in [
            "/api/devices/guest-light/state",
            "/api/devices/guest-light/history",
            "/api/layouts/week-13",
            "/api/layouts/week-13/pascal",
            "/api/users",
            "/api/guests",
            "/api/energy",
        ]:
            assert client.get(endpoint).status_code == 403
        assert client.get("/api/devices/lamp-7/state").is_success
        assert (
            client.get("/api/devices/lamp-7/commands/owner-command").status_code == 404
        )
        assert (
            client.post("/api/devices/lamp-7/commands", json=command).status_code == 409
        )
        assert (
            client.post("/api/devices/guest-light/commands", json=command).status_code
            == 403
        )
        assert client.get("/api/devices/lamp-7/history").json() == []
        with client.websocket_connect("/api/ws?devices=all") as socket:
            snapshot = socket.receive_json()
            assert list(snapshot["devices"]) == ["lamp-7"]
            assert "state" not in snapshot
            command |= {"requestId": "guest-command", "value": False}
            assert (
                client.post("/api/devices/lamp-7/commands", json=command).status_code
                == 202
            )
            assert socket.receive_json()["command"]["requestId"] == "guest-command"
        assert (
            client.get("/api/devices/lamp-7/history").json()[0]["requestId"]
            == "guest-command"
        )
        assert client.get("/api/devices/lamp-7/commands/guest-command").is_success
        assert client.post("/api/scenes/Home/run", json={}).status_code == 403


def test_revocation_closes_idle_sockets_and_stops_queued_scene_steps(
    tmp_path, monkeypatch
):
    monkeypatch.setenv("SMART_HOME_PASSWORD", "household-password")
    with TestClient(create_app(tmp_path / "revoke.db")) as client:
        admin = {"password": "household-password"}
        sign_in(client, admin)
        admin_cookie = client.cookies.get("haven")
        details, credentials = grant(
            client, rooms=["living"], devices=[], actions=["control", "scenes"]
        )
        scene = {
            "id": "DelayedLight",
            "name": "访客灯光",
            "english": "Delayed light",
            "room": "living",
            "actions": [
                {"deviceId": "lamp-7", "capability": "power", "value": True, "delay": 4}
            ],
        }
        assert client.put("/api/scenes/DelayedLight", json=scene).is_success
        sign_in(client, credentials)
        old = client.cookies.get("haven")
        assert sign_in(client, credentials)["guest"]["username"] == details["username"]
        home = client.get("/api/home").json()
        assert "presence" not in home["devices"]
        assert {item["id"] for item in home["scenes"]} >= {"DelayedLight", "Movie"}
        assert "Away" not in {item["id"] for item in home["scenes"]}
        assert client.post("/api/scenes/Away/run", json={}).status_code == 404
        assert (
            client.post(
                "/api/scenes/DelayedLight/run", json={"deviceIds": ["guest-light"]}
            ).status_code
            == 403
        )
        assert client.post("/api/scenes/DelayedLight/run", json={}).is_success
        assert (
            client.post(
                "/api/scenes/anything/restore", json={"confirm": True}
            ).status_code
            == 403
        )
        with client.websocket_connect("/api/ws") as socket:
            assert socket.receive_json()["type"] == "snapshot"
            client.cookies.clear()
            client.cookies.set("haven", admin_cookie)
            assert (
                client.delete("/api/guests/" + details["username"]).json()["status"]
                == "revoked"
            )
            with pytest.raises(WebSocketDisconnect) as error:
                socket.receive_json()
            assert error.value.code == 1008
        client.cookies.clear()
        client.cookies.set("haven", old)
        assert client.get("/api/home").status_code == 401
        assert client.post("/api/session", json=credentials).status_code == 401
        client.cookies.clear()
        client.cookies.set("haven", admin_cookie)
        for _ in range(30):
            fresh = client.post("/api/scenes/Reading/run", json={"deviceIds": []})
            if fresh.is_success:
                break
            sleep(0.02)
        else:
            pytest.fail("Revoked guest scene still blocks household scenes")
        assert client.get("/api/devices/lamp-7/state").json()["value"] is False


def test_grant_expiration_uses_wall_time_and_persists_across_restart(
    tmp_path, monkeypatch
):
    monkeypatch.setenv("SMART_HOME_PASSWORD", "household-password")
    clock = SimpleNamespace(time=lambda: 1_800_000_000.0)
    monkeypatch.setattr("app.guests.time", clock)
    db = tmp_path / "expiry.db"

    with TestClient(create_app(db)) as client:
        sign_in(client, {"password": "household-password"})
        _, credentials = grant(client, minutes=1, actions=[])
    with TestClient(create_app(db)) as client:
        sign_in(client, credentials)
        assert client.get("/api/devices/lamp-7/history").status_code == 403
        assert client.post("/api/devices/lamp-7/commands", json={}).status_code == 403
        with client.websocket_connect("/api/ws") as socket:
            assert socket.receive_json()["type"] == "snapshot"
            clock.time = lambda: 1_800_000_061.0
            assert client.get("/api/home").status_code == 401
            with pytest.raises(WebSocketDisconnect) as error:
                socket.receive_json()
            assert error.value.code == 1008
        assert client.post("/api/session", json=credentials).status_code == 401
        sign_in(client, {"password": "household-password"})
        assert client.get("/api/guests").json()[0]["status"] == "expired"
