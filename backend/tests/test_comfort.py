from time import sleep

from fastapi.testclient import TestClient

from app.main import create_app


def test_comfort_proposal_requires_current_consent_from_two_distinct_accounts(
    tmp_path, monkeypatch
):
    monkeypatch.setenv("SMART_HOME_PASSWORD", "owner-comfort-password")
    db = tmp_path / "comfort.db"
    admin = {"password": "owner-comfort-password"}
    resident = {"username": "lin", "password": "resident-comfort-password"}
    url = "/api/comfort/study"

    def login(client, credentials):
        assert client.post("/api/session", json=credentials).is_success

    def room(client):
        return client.get("/api/comfort").json()["study"]

    with TestClient(create_app(db)) as owner:
        login(owner, admin)
        assert owner.post("/api/users", json=resident).is_success
        assert owner.put(url, json={"temperature": 21, "humidity": 45}).is_success
        assert room(owner)["proposal"] is None
        guest = owner.post(
            "/api/guests",
            json={
                "label": "Guest",
                "minutes": 1,
                "rooms": ["study"],
                "devices": [],
                "actions": [],
            },
        ).json()["credentials"]

        member = TestClient(owner.app)
        login(member, resident)
        assert member.put(url, json={"temperature": 27, "humidity": 55}).is_success
        proposal = room(owner)["proposal"]
        assert proposal["target"] == {"temperature": 24, "humidity": 50}
        assert room(owner)["preference"] == {"temperature": 21, "humidity": 45}
        assert room(member)["preference"] == {"temperature": 27, "humidity": 55}
        assert "lin" not in str(room(owner))
        vote = {"revision": proposal["revision"], "accept": True}
        assert owner.post(url + "/consent", json=vote).is_success
        assert owner.post(url + "/consent", json=vote).is_success
        assert room(member)["proposal"]["accepted"] == 1
        assert room(member)["applied"] is None
        assert member.put(url, json={"temperature": 25, "humidity": 55}).is_success
        assert member.post(url + "/consent", json=vote).status_code == 409
        fresh = {"revision": room(member)["proposal"]["revision"], "accept": True}
        assert member.post(url + "/consent", json=fresh).is_success
        assert room(owner)["applied"] is None
        assert owner.post(url + "/consent", json=fresh).is_success
        assert room(owner)["applied"] == {"temperature": 23, "humidity": 50}

        visitor = TestClient(owner.app)
        login(visitor, guest)
        assert visitor.get("/api/comfort").status_code == 403
        assert visitor.post(url + "/consent", json=fresh).status_code == 403

    with TestClient(create_app(db)) as owner:
        login(owner, admin)
        assert room(owner)["applied"] == {"temperature": 23, "humidity": 50}
        for _ in range(120):
            climate = owner.get("/api/home").json()["climate"]["study"]
            if climate["target"] == 23:
                assert climate["effectiveHumidityTarget"] == 50
                break
            sleep(0.025)
        else:
            raise AssertionError("Climate policy did not adopt the agreed targets")
        assert owner.post(url + "/consent", json=fresh | {"accept": False}).is_success
        assert room(owner)["applied"] is None


def test_disabling_member_retires_existing_agreement_and_old_votes(
    tmp_path, monkeypatch
):
    monkeypatch.setenv("SMART_HOME_DEMO", "1")
    db = tmp_path / "membership.db"
    url = "/api/comfort/study"

    with TestClient(create_app(db)) as owner:
        assert owner.post("/api/session", json={"password": "HavenAdmin@26"}).is_success
        lin = {"username": "lin", "password": "resident-comfort-password"}
        assert owner.post("/api/users", json=lin).is_success
        assert owner.put(url, json={"temperature": 22, "humidity": 45}).is_success
        member = TestClient(owner.app)
        assert member.post("/api/session", json=lin).is_success
        assert member.put(url, json={"temperature": 26, "humidity": 55}).is_success
        proposal = owner.get("/api/comfort").json()["study"]["proposal"]
        vote = {"revision": proposal["revision"], "accept": True}
        assert owner.post(url + "/consent", json=vote).is_success
        assert member.post(url + "/consent", json=vote).is_success
        assert owner.get("/api/comfort").json()["study"]["applied"]
        assert owner.put("/api/users/lin", json={"enabled": False}).is_success
        study = owner.get("/api/comfort").json()["study"]
        assert study["applied"] is None and study["proposal"] is None

    with TestClient(create_app(db)) as owner:
        assert owner.post("/api/session", json={"password": "HavenAdmin@26"}).is_success
        assert owner.put("/api/users/lin", json={"enabled": True}).is_success
        study = owner.get("/api/comfort").json()["study"]
        assert study["applied"] is None
        assert study["proposal"]["accepted"] == 0
        assert owner.post(url + "/consent", json=vote).status_code == 409
