import json
import logging

from fastapi.testclient import TestClient

from app.main import create_app

STATE = "/api/devices/ac-1/state"
COMMANDS = "/api/devices/ac-1/commands"
SOCKET = "/api/ws?devices=all"


def test_unknown_target_preserves_legacy_command_validation(tmp_path):
    with TestClient(create_app(tmp_path / "legacy.sqlite3")) as client:
        response = client.post(
            "/api/devices/missing/commands",
            json={"requestId": "legacy", "capability": "power", "value": 1},
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "invalid_command"


def test_ac_typed_confirmations_and_replay_survive_restart(tmp_path, caplog):
    caplog.set_level(logging.INFO, logger="app.commands")
    database = tmp_path / "ac.sqlite3"
    with TestClient(create_app(database)) as client:
        initial = client.get(STATE).json()
        assert {state["capability"]: state["value"] for state in initial["states"]} == {
            "power": False,
            "mode": "cool",
            "targetTemperature": 24,
        }
        with client.websocket_connect(SOCKET) as socket:
            assert socket.receive_json()["devices"]["ac-1"] == initial
            for capability, value in (
                ("power", True),
                ("mode", "dry"),
                ("targetTemperature", 21),
            ):
                body = {
                    "requestId": capability,
                    "capability": capability,
                    "value": value,
                }
                accepted = client.post(COMMANDS, json=body)
                assert accepted.status_code == 202
                event = socket.receive_json()
                assert event["type"] == "command.succeeded"
                assert event["state"]["value"] == value
                assert type(event["state"]["value"]) is type(value)
                replay = client.post(COMMANDS, json=body)
                assert replay.status_code == 200
                assert replay.json() == event["command"]
        confirmed = client.get(STATE).json()
    with TestClient(create_app(database)) as client:
        assert client.get(STATE).json() == confirmed
    trace = [
        entry["event"]
        for record in caplog.records
        if record.name == "app.commands"
        and (entry := json.loads(record.message))["requestId"] == "mode"
    ]
    assert trace == [
        "command.accepted",
        "command.dispatched",
        "command.terminal",
        "command.published",
        "command.replayed",
    ]


def test_ac_invalid_intents_and_missed_timeout_preserve_confirmation(tmp_path):
    with TestClient(
        create_app(
            tmp_path / "timeout.sqlite3",
            simulator_mode="timeout",
            command_timeout_seconds=0.05,
        )
    ) as client:
        initial = client.get(STATE).json()
        for capability, value, code in (
            ("power", 1, "invalid_command"),
            ("mode", "heat", "invalid_command"),
            ("targetTemperature", 21.5, "invalid_command"),
            ("targetTemperature", 32, "invalid_command"),
            ("swing", True, "unsupported_capability"),
        ):
            response = client.post(
                COMMANDS,
                json={
                    "requestId": "invalid",
                    "capability": capability,
                    "value": value,
                },
            )
            assert response.status_code == 422
            assert response.json()["error"]["code"] == code
        assert client.get(f"{COMMANDS}/invalid").status_code == 404
        body = {"requestId": "timeout", "capability": "power", "value": True}
        assert client.post(COMMANDS, json=body).status_code == 202
        with client.websocket_connect(SOCKET) as socket:
            snapshot = socket.receive_json()
            assert snapshot["devices"]["ac-1"] == initial
            if snapshot["revision"] == 0:
                assert socket.receive_json()["type"] == "command.timed_out"
        with client.websocket_connect(SOCKET) as socket:
            snapshot = socket.receive_json()
            assert snapshot["revision"] == 1
            assert snapshot["devices"]["ac-1"] == initial
        assert client.get(f"{COMMANDS}/timeout").json()["status"] == "timed_out"
        assert client.post(COMMANDS, json=body).status_code == 200
