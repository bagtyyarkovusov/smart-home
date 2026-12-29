import sqlite3
from time import sleep

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth import install_sessions
from app.energy import add_energy_routes
from app.main import create_app
from app.persistence import SqliteStore
from app.scenes import SceneBusy

URL = "/api/energy"


def test_energy_changes_persist_and_midnight_has_no_solar(tmp_path):
    db = tmp_path / "energy.db"
    with TestClient(create_app(db)) as client:
        response = client.post(URL, json={"hour": 12, "weather": "clear"})
        assert response.status_code == 200
        assert response.json()["solarKW"] == 6
        assert client.post(URL, json={"hour": 0}).json()["solarKW"] == 0
    with TestClient(create_app(db)) as client:
        assert client.get(URL).json()["solarKW"] == 0


def test_residents_can_operate_but_not_change_simulation(tmp_path, monkeypatch):
    monkeypatch.setenv("SMART_HOME_DEMO", "1")
    with TestClient(create_app(tmp_path / "home.db")) as client:
        assert client.get(URL).status_code == 401
        assert (
            client.post(
                "/api/session",
                json={"username": "resident", "password": "HavenHome@26"},
            ).status_code
            == 200
        )
        assert client.post(URL, json={"speed": 3600, "mode": "eco"}).status_code == 403
        assert client.get(URL).json()["mode"] == "balanced"
        assert client.post(URL, json={"mode": "eco", "door": "open"}).status_code == 200
        assert client.post(URL, json={"obstructed": True}).status_code == 403


@pytest.fixture
def sim(tmp_path):
    app = FastAPI()
    store = SqliteStore(tmp_path / "energy.db")
    store.initialize()
    install_sessions(app, store, fixture=True)
    now = 1

    def snapshot(device):
        return {"states": [{"capability": "power", "value": device == "heater"}]}

    scenes = []

    def run_scene(name, owner, run_id=None):
        if post.scene_busy:
            raise SceneBusy("Scene running")
        scenes.append((name, owner, run_id))
        return {"status": "pending"}

    add_energy_routes(
        app,
        store,
        snapshot,
        run_scene,
        clock=lambda: now,
    )
    with TestClient(app) as client:

        def post(seconds=0, **patch):
            nonlocal now
            now += seconds
            return client.post(URL, json=patch) if patch else client.get(URL)

        post.scenes = scenes
        post.scene_busy = False
        yield post


def test_charging_and_door_interlocks(sim):
    assert sim(vehicle="depart").status_code == 409
    assert sim(door="open", enabled=True).json()["evKW"] == 7
    assert sim(4, vehicle="depart").status_code == 409
    leaving = sim(enabled=False, vehicle="depart").json()["garage"]
    assert leaving["vehiclePhase"] == "reversing"
    assert not leaving["parked"]
    assert sim(enabled=True).status_code == 409
    assert sim(1, door="close").status_code == 409
    assert sim(3.5).json()["garage"]["vehiclePhase"] == "pulling-away"
    assert sim(3).json()["garage"]["vehiclePhase"] == "away"
    arriving = sim(vehicle="arrive", comingHome=True).json()["garage"]
    assert arriving["vehiclePhase"] == "arriving"
    assert not arriving["parked"]
    assert sim(1, vehicle="arrive").status_code == 409
    assert sim(vehicle="depart").status_code == 409
    assert sim(door="close").status_code == 409
    assert sim(enabled=True).status_code == 409
    assert sim.scenes == []
    sim.scene_busy = True
    assert sim(11).json()["garage"]["parked"]
    assert sim.scenes == []
    sim.scene_busy = False
    assert sim(2).json()["garage"]["parked"]
    assert sim().json()["garage"]["parked"]
    assert [name for name, _, _ in sim.scenes] == ["Home"]
    assert sim(door="close").json()["garage"]["motion"] == -1
    assert sim(1, obstructed=True).json()["garage"]["motion"] == 1
    assert sim(door="close").status_code == 409
    assert sim(obstructed=False, enabled=True, solarOnly=True).json()["evKW"] < 6
    assert sim(fault=True, door="open").status_code == 409
    assert sim(speed=3601).status_code == 422


def test_hourly_costs_charge_limits_and_overnight_window(sim):
    assert (
        sim(hour=21, speed=3600, enabled=True, schedule=True, mode="backup").json()[
            "evKW"
        ]
        == 0
    )
    paused = sim().json()
    assert paused["garage"]["connected"]
    assert not paused["garage"]["charging"]
    night = sim(2).json()
    assert night["evKW"] == 7
    assert night["watts"]["heater"] == 1800
    totals = night["days"]["1"]
    assert totals["usage"] == pytest.approx(10.602)
    assert totals["cost"] == pytest.approx(6.3612)
    assert totals["devices"]["heater"] == pytest.approx(3.6)
    assert totals["rooms"]["garage"] == pytest.approx(7)
    assert night["hours"][22] == pytest.approx(8.801)
    assert sim(limit=4).json()["evKW"] == pytest.approx(2.199)
    assert sim(schedule=True, start=2, end=2).status_code == 409
    morning = sim(9, mode="balanced").json()
    assert morning["day"] == 2
    assert morning["evPct"] == 80
    assert morning["evKW"] == 0


def test_battery_never_exceeds_operating_range(sim):
    assert sim(speed=3600, peak=12).json()["batteryKW"] == -5
    assert sim(1).json()["batteryPct"] == 93.33
    assert sim(1).json()["batteryPct"] == 95
    assert sim(hour=19, enabled=True).json()["batteryKW"] == 5
    assert sim(4).json()["batteryPct"] == 20


def test_clock_rolls_over_on_exact_midnight(sim):
    sim(hour=0, speed=3600)
    day = sim(24).json()
    assert day["day"] == 2
    assert day["hour"] == 0
    assert day["hours"] == [0] * 24
    assert day["days"]["1"]["usage"] == pytest.approx(43.224)


def test_season_and_clouds_reduce_solar_output(sim):
    assert sim(hour=12, season="summer").json()["solarKW"] == 6
    assert sim(season="winter").json()["solarKW"] == pytest.approx(3.6)
    assert sim(weather="rain").json()["solarKW"] == pytest.approx(0.72)
    assert sim(hour=7).json()["solarKW"] == 0
    assert sim(season="any").status_code == 422


def test_arrival_retries_a_failed_scene_write_and_runs_home_once(tmp_path, monkeypatch):
    now = 0.0
    failed_ids = []
    persist = SqliteStore.persist

    def clocked_routes(*args, **kwargs):
        return add_energy_routes(*args, **kwargs, clock=lambda: now)

    def fail_first_home_write(store, name, document, entry=None):
        if name == "runs" and document[0]["sceneId"] == "Home" and not failed_ids:
            failed_ids.append(document[0]["id"])
            raise sqlite3.OperationalError("simulated write interruption")
        return persist(store, name, document, entry)

    monkeypatch.setattr("app.main.add_energy_routes", clocked_routes)
    monkeypatch.setattr(SqliteStore, "persist", fail_first_home_write)
    app = create_app(tmp_path / "arrival.db")
    with TestClient(app, raise_server_exceptions=False) as client:
        assert client.post(URL, json={"door": "open", "comingHome": True}).is_success
        now += 4
        assert client.post(URL, json={"vehicle": "depart"}).is_success
        now += 8
        assert client.post(URL, json={"vehicle": "arrive"}).is_success
        now += 10
        for _ in range(150):
            client.get(URL)
            runs = client.get("/api/home").json()["runs"]
            if runs and runs[0]["status"] != "pending":
                break
            sleep(0.02)
        assert [run["id"] for run in runs] == failed_ids
        assert len(runs) == 1
        assert runs[0]["status"] == "succeeded"
