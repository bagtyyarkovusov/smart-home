from time import sleep

from fastapi.testclient import TestClient

from app.main import create_app


def wait_for_run(client):
    for _ in range(150):
        runs = client.get("/api/home").json()["runs"]
        if runs and runs[0]["status"] != "pending":
            return runs[0]
        sleep(0.02)
    raise AssertionError("No completed scene")


def test_save_personal_copy_and_favorite_without_changing_shared_scene(tmp_path):
    db = tmp_path / "copy.db"
    with TestClient(create_app(db)) as client:
        shared = next(
            s for s in client.get("/api/home").json()["scenes"] if s["id"] == "Movie"
        )
        url = "/api/scenes/my-film"
        copy = shared | {"id": "my-film", "english": "Film night"}
        assert client.put(url + "/personal", json=copy).status_code == 200
        assert client.put(url + "/favorite", json={"favorite": True}).is_success
        assert client.put(url + "/personal", json=copy | {"name": "电影"}).is_success
    with TestClient(create_app(db)) as client:
        home = client.get("/api/home").json()
        assert home["favorites"] == ["my-film"]
        assert home["personal"] == ["my-film"]
        assert shared in home["scenes"]
        assert copy | {"name": "电影"} in home["scenes"]
        assert client.post(url + "/run", json={"deviceIds": ["tv"]}).is_success
        assert wait_for_run(client)["status"] == "partial"


def test_restore_requires_confirmation_and_only_changes_successful_actions(tmp_path):
    with TestClient(create_app(tmp_path / "restore.db")) as client:
        client.post("/api/scenes/Movie/run", json={"deviceIds": ["lamp-7"]})
        run = wait_for_run(client)
        assert run["status"] == "partial"
        url = "/api/scenes/" + run["id"] + "/restore"
        assert client.post(url, json={"confirm": False}).status_code == 422
        assert client.post(url, json={"confirm": True}).is_success
        result = wait_for_run(client)
        assert result["status"] == "succeeded"
        assert [(a["capability"], a["value"]) for a in result["actions"]] == [
            ("brightness", 100),
            ("power", False),
        ]
        assert client.post(url, json={"confirm": True}).status_code == 409


def test_daily_schedule_fires_without_page_and_does_not_replay_on_restart(
    tmp_path, monkeypatch
):
    from datetime import UTC, datetime

    class Clock:
        @staticmethod
        def now(zone):
            return datetime(2026, 8, 8, 2, 15, tzinfo=UTC)

    monkeypatch.setattr("app.scenes.datetime", Clock)
    db = tmp_path / "schedule.db"
    url = "/api/scenes/Reading/schedule"
    schedule = {
        "time": "02:15",
        "zone": "UTC",
        "deviceIds": ["lamp-7"],
    }
    with TestClient(create_app(db)) as client:
        assert client.put(url, json=schedule | {"time": "25:10"}).status_code == 422
        assert client.put(url, json=schedule | {"zone": "Mars"}).status_code == 422
        assert client.put(url, json=schedule).is_success
        assert wait_for_run(client)["scheduled"]
    with TestClient(create_app(db)) as client:
        sleep(0.2)
        home = client.get("/api/home").json()
        assert len(home["runs"]) == 1
        assert home["schedules"]["Reading"]["zone"] == "UTC"
        assert client.delete(url).is_success
        assert client.get("/api/home").json()["schedules"] == {}


def test_resident_cannot_read_or_change_other_presets_or_simulate(
    tmp_path, monkeypatch
):
    from app.auth import DEMO

    monkeypatch.setenv("SMART_HOME_DEMO", "1")
    monkeypatch.delenv("SMART_HOME_PASSWORD", raising=False)
    with TestClient(create_app(tmp_path / "roles.db")) as client:

        def login(name):
            body = {"username": name, "password": DEMO[name]}
            assert client.post("/api/session", json=body).is_success

        login("resident")
        movie = next(
            s for s in client.get("/api/home").json()["scenes"] if s["id"] == "Movie"
        )
        assert client.put("/api/scenes/Movie", json=movie).status_code == 403
        assert client.post("/api/scenes/Movie/run", json={"deviceIds": []}).is_success
        url = "/api/scenes/mine"
        private = movie | {"id": "mine", "english": "Private night"}
        sensor = {"deviceId": "presence", "capability": "occupied", "value": True}
        assert (
            client.put(
                url + "/personal", json=private | {"actions": [sensor]}
            ).status_code
            == 403
        )
        assert client.put(url + "/personal", json=private).is_success
        assert client.put(url + "/favorite", json={"favorite": True}).is_success
        assert client.post(url + "/run", json={}).is_success
        run = wait_for_run(client)
        climate = "/api/climate/bath"
        for patch in [
            {"temperature": 7},
            {"offline": True},
            {"outdoor": 0},
            {"season": "winter"},
            {"humidity": 74},
        ]:
            assert client.put(climate, json=patch).status_code == 403
        assert client.post(climate + "/shower").status_code == 403
        assert client.put(climate, json={"humidityTarget": 50}).is_success
        assert client.get("/api/home").json()["activity"] == []
        login("admin")
        home = client.get("/api/home").json()
        assert home["favorites"] == home["runs"] == home["personal"] == []
        assert "Private night" not in str(home)
        assert client.post(url + "/run", json={}).status_code == 404
        restore = f"/api/scenes/{run['id']}/restore"
        assert client.post(restore, json={"confirm": True}).status_code == 409


def test_due_preset_waits_for_a_busy_scene_unless_cancelled(tmp_path):
    from datetime import UTC, datetime, timedelta

    from app.persistence import SqliteStore
    from app.presets import PresetBook, Schedule

    store = SqliteStore(tmp_path / "queue.db")
    store.initialize()
    book = PresetBook(store)
    due = datetime(2026, 8, 8, 2, 15, tzinfo=UTC)
    settings = Schedule(time="10:15", zone="Asia/Shanghai", deviceIds=["lamp-7"])
    book.schedule("admin", "Movie", settings)
    book.schedule("admin", "Reading", settings)
    assert book.claim_due(due, ready=False) is None
    book.schedule("admin", "Movie", None)
    later = due + timedelta(minutes=2)
    assert book.claim_due(later, ready=True) == ("admin", "Reading", ["lamp-7"])
    assert book.claim_due(later, ready=True) is None
