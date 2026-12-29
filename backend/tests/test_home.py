from fastapi.testclient import TestClient

from app.main import create_app


def test_every_confirmed_capability_survives_restart_with_history(tmp_path):
    db = tmp_path / "test.db"
    with (
        TestClient(create_app(db)) as client,
        client.websocket_connect("/api/ws?devices=all") as ws,
    ):
        snapshot = ws.receive_json()
        assert "shade-living" in snapshot["devices"]
        for device, capability, value in [
            ("lamp-7", "brightness", 34),
            ("shade-living", "opening", 10),
            ("dehumidifier", "power", True),
        ]:
            result = client.post(
                f"/api/devices/{device}/commands",
                json={
                    "requestId": device,
                    "capability": capability,
                    "value": value,
                },
            )
            assert result.status_code == 202
            assert ws.receive_json()["state"]["value"] == value
    with TestClient(create_app(db)) as client:
        data = client.get("/api/home").json()
        assert data["devices"]["shade-living"]["states"][0]["value"] == 10
        lamp = client.get("/api/devices/lamp-7/history").json()[0]
        assert lamp["previous"] == 100
        assert lamp["value"] == 34
        assert lamp["status"] == "succeeded"


def settle(client):
    import time

    for _ in range(120):
        run = client.get("/api/home").json()["runs"][0]
        if run["status"] != "pending":
            return run
        time.sleep(0.02)
    raise AssertionError("Run did not finish")


def test_scoped_scene_condition_skips_unbound_and_reports_actual_outcomes(tmp_path):
    db = tmp_path / "scenes.db"
    scene = {
        "id": "Reading",
        "name": "读书",
        "english": "Books",
        "room": "living",
        "actions": [
            {"deviceId": "lamp-7", "capability": "power", "value": True, "delay": 0}
        ],
        "condition": {
            "room": "living",
            "metric": "temperature",
            "op": ">",
            "value": 40,
        },
    }
    run = "/api/scenes/Reading/run"
    with TestClient(create_app(db)) as client:
        url = "/api/scenes/Reading"
        assert (
            client.put(
                url, json=scene | {"room": "kitchen", "condition": None}
            ).status_code
            == 422
        )
        assert client.put(url, json=scene).status_code == 200
        assert client.post(run, json={}).json()["status"] == "skipped"
        assert client.put(url, json=scene | {"condition": None}).status_code == 200
        assert client.post(run, json={"deviceIds": []}).json()["status"] == "skipped"
        assert client.get("/api/devices/lamp-7/history").json() == []
        assert client.post(run, json={}).json()["status"] == "pending"
        assert settle(client)["status"] == "succeeded"
    with TestClient(
        create_app(db, simulator_mode="timeout", command_timeout_seconds=0.05)
    ) as client:
        result = client.post(run, json={}).json()
        assert result["english"] == "Books"
        finished = settle(client)
        assert finished["status"] == "failed"
        assert finished["actions"][0]["status"] == "timed_out"
        assert client.get("/api/devices/lamp-7/state").json()["value"] is True


def test_shower_feedback_controls_dehumidifier_and_manual_override(tmp_path):
    import time

    with TestClient(create_app(tmp_path / "air.db")) as client:
        bath = "/api/climate/bath"
        assert (
            client.put(bath, json={"auto": True, "humidityTarget": 60}).status_code
            == 200
        )
        with client.websocket_connect("/api/ws?devices=all") as socket:
            socket.receive_json()
            wet = client.post(bath + "/shower", json={}).json()
            assert wet["humidity"] > 80
            reports = [socket.receive_json()["state"] for _ in range(2)]
            assert {r["deviceId"]: r["value"] for r in reports} == {
                "dehumidifier": True,
                "exhaust": True,
            }
            time.sleep(2.3)
            damp = client.get("/api/home").json()["climate"]["bath"]
            assert damp["humidity"] < wet["humidity"]
            client.post(
                "/api/devices/dehumidifier/commands",
                json={"requestId": "manual", "capability": "power", "value": False},
            )
            assert socket.receive_json()["state"]["value"] is False
            assert client.get("/api/home").json()["climate"]["bath"]["overrideUntil"]
            assert client.put(bath, json={"offline": True}).json()["offline"] is True
            assert client.put(bath, json={"humidity": 110}).status_code == 422


def test_read_only_summaries_ground_answers_in_local_outcomes(tmp_path):
    with TestClient(create_app(tmp_path / "log.db")) as client:
        entry = {"requestId": "abc", "capability": "opening", "value": 101}
        assert client.post("/api/devices/shade/commands", json=entry).status_code == 422
        for mode in ("analyze", "ask", "summarize"):
            response = client.post(
                f"/api/ai/logs/{mode}",
                json={"language": "en", "question": "Were any commands rejected?"},
            )
            assert response.status_code == 200
            answer = response.json()
            assert answer["provider"] == "local"
            assert "1" in answer["answer"]
        assert len(client.get("/api/home").json()["activity"]) == 1
        assert client.get("/api/devices/shade/state").json()["states"][0]["value"] == 75


def test_manual_intent_cancels_waiting_action_and_replay_does_not_override(tmp_path):
    db = tmp_path / "manual.db"
    with TestClient(create_app(db)) as client:
        action = {
            "deviceId": "lamp-7",
            "capability": "power",
            "value": True,
            "delay": 1,
        }
        scene = {
            "id": "Delayed",
            "name": "延迟",
            "english": "Delayed",
            "room": "living",
            "actions": [action],
        }
        assert client.put("/api/scenes/Delayed", json=scene).status_code == 200
        start = "/api/scenes/Delayed/run"
        assert client.post(start, json={}).status_code == 200
        assert client.post(start, json={}).status_code == 409
        manual = {"requestId": "priority", "capability": "power", "value": False}
        assert (
            client.post("/api/devices/lamp-7/commands", json=manual).status_code == 202
        )
        assert settle(client)["status"] == "skipped"
        assert client.get("/api/devices/lamp-7/state").json()["value"] is False
        assert client.post(start, json={}).status_code == 200
        assert (
            client.post("/api/devices/lamp-7/commands", json=manual).status_code == 200
        )
        assert settle(client)["status"] == "succeeded"


def test_complete_lamp_snapshot_and_legacy_state_after_brightness_change(tmp_path):
    with (
        TestClient(create_app(tmp_path / "lamp.db")) as client,
        client.websocket_connect("/api/ws?devices=all") as ws,
    ):
        ws.receive_json()
        data = {"requestId": "low", "capability": "brightness", "value": 15}
        client.post("/api/devices/lamp-7/commands", json=data)
        assert ws.receive_json()["state"]["value"] == 15
        path = "/api/devices/lamp-7/state"
        assert client.get(path).json()["capability"] == "power"
        assert client.get(path + "?all=true").json()["states"][0]["value"] == 15


def test_seasonal_control_gap_and_stale_condition(tmp_path):
    with TestClient(create_app(tmp_path / "climate.db")) as client:
        url = "/api/climate/study"
        body = {"auto": True, "season": "summer", "temperature": 26.9, "outdoor": 34}
        api = "/api/devices/ac-1/state"

        def power():
            return next(
                s["value"]
                for s in client.get(api).json()["states"]
                if s["capability"] == "power"
            )

        with client.websocket_connect("/api/ws?devices=all") as ws:
            ws.receive_json()
            assert client.put(url, json=body).json()["target"] == 26
            assert ws.receive_json()["state"]["value"] == 26
            assert power() is False
            client.put(url, json={"temperature": 27})
            assert ws.receive_json()["state"]["value"] is True
            client.put(url, json={"temperature": 26.2})
            assert power() is True
            client.put(url, json={"temperature": 26})
            assert ws.receive_json()["state"]["value"] is False
        assert (
            client.put(url, json={"season": "winter", "outdoor": -20}).json()["target"]
            == 22
        )
        assert (
            client.put(url, json={"season": "spring"})
            .json()["reasonEn"]
            .startswith("Prefer natural")
        )
        client.put(url, json={"offline": True})
        scene = {
            "id": "Hot",
            "name": "高温",
            "english": "Hot",
            "room": "study",
            "condition": {
                "room": "study",
                "metric": "temperature",
                "op": ">",
                "value": 10,
            },
            "actions": [{"deviceId": "ac-1", "capability": "power", "value": True}],
        }
        assert client.put("/api/scenes/Hot", json=scene).status_code == 200
        assert client.post("/api/scenes/Hot/run", json={}).json()["status"] == "skipped"


def test_rejection_is_terminal_without_changing_state_and_replay_is_safe(tmp_path):
    with (
        TestClient(
            create_app(tmp_path / "reject.db", simulator_mode="reject")
        ) as client,
        client.websocket_connect("/api/ws") as ws,
    ):
        original = ws.receive_json()["state"]
        url = "/api/devices/lamp-7/commands"
        body = {"requestId": "occupied", "capability": "power", "value": True}
        assert client.post(url, json=body).status_code == 202
        assert ws.receive_json()["type"] == "command.rejected"
        assert client.post(url, json=body).json()["status"] == "rejected"
        assert client.get("/api/devices/lamp-7/state").json() == original
        events = client.get("/api/devices/lamp-7/history").json()
        assert [entry["status"] for entry in events] == ["rejected"]


def test_interrupted_scene_waits_for_control_deadline_without_duplicate_dispatch(
    tmp_path,
):
    import time

    db = tmp_path / "restart.db"
    with TestClient(
        create_app(db, simulator_mode="timeout", command_timeout_seconds=0.65)
    ) as client:
        r = client.post("/api/scenes/Home/run", json={"deviceIds": ["lamp-7"]}).json()
        rid = r["actions"][0]["requestId"]
        url = "/api/devices/lamp-7/commands/" + rid
        for _ in range(30):
            if client.get(url).status_code == 200:
                break
            time.sleep(0.005)
        assert client.get(url).json()["status"] == "pending"
    with TestClient(create_app(db)) as client:
        run = settle(client)
        assert run["actions"][0]["status"] == "timed_out"
        assert client.get(url).json()["status"] == "timed_out"
        assert len(client.get("/api/devices/lamp-7/history").json()) == 1
