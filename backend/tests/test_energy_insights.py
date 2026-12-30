import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth import install_sessions
from app.energy import add_energy_routes
from app.persistence import SqliteStore


@pytest.fixture
def energy_client(tmp_path):
    app = FastAPI()
    store = SqliteStore(tmp_path / "energy.sqlite3")
    store.initialize()
    install_sessions(app, store, fixture=True)
    now = [1.0]

    def snapshot(device):
        return {"states": [{"capability": "power", "value": device == "heater"}]}

    add_energy_routes(
        app, store, snapshot, lambda *_: {"status": "pending"}, clock=lambda: now[0]
    )
    with TestClient(app) as client:
        yield client, now


def test_room_cost_reconciles_and_forecast_does_not_advance_household(energy_client):
    client, now = energy_client
    client.post("/api/energy", json={"hour": 23.5, "speed": 3600, "mode": "backup"})
    now[0] += 1
    reading = client.get("/api/energy").json()
    yesterday = reading["days"]["1"]
    assert reading["day"] == 2
    assert yesterday["cost"] == pytest.approx(0.5403)
    assert sum(
        room["cost"] for room in yesterday["roomCost"].values()
    ) == pytest.approx(yesterday["cost"])
    estimate = client.get("/api/energy/forecast").json()["hours"]
    assert [row["hour"] for row in estimate] == [0.5, 1.5, 2.5, 3.5, 4.5, 5.5]
    assert estimate[0]["gridKW"] == 1.8
    assert client.get("/api/energy").json() == reading


def test_energy_alerts_use_wall_time_and_explain_the_load(energy_client):
    client, now = energy_client
    initial = client.post("/api/energy", json={"limit": 1, "speed": 3600}).json()[
        "anomalies"
    ]
    assert initial == [{"code": "load_limit", "at": 1.0, "kw": 1.8, "limit": 1.0}]
    now[0] += 299
    assert client.get("/api/energy").json()["anomalies"] == initial
    now[0] += 1
    assert len(client.get("/api/energy").json()["anomalies"]) == 2


def test_replay_has_weather_occupancy_and_scenes_and_is_independent(energy_client):
    client, _ = energy_client
    before = client.get("/api/energy").json()
    frames = client.get("/api/energy/demo").json()["frames"]
    assert len(frames) == 48
    assert (frames[0]["scene"], frames[0]["room"]) == ("Sleep", "bedroom")
    assert (frames[30]["weather"], frames[30]["scene"], frames[30]["room"]) == (
        "rain",
        "Away",
        "",
    )
    assert (frames[36]["scene"], frames[36]["room"]) == ("Home", "living")
    assert client.get("/api/energy").json() == before
