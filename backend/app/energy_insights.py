"""Explainable estimates and a separate, replayable sample day."""

from app.device_config import DEVICE_ROOM

ALERT_COOLDOWN = 300


def record_anomalies(state, power, now):
    """Measure cooldowns in elapsed wall time, independently of simulation speed."""
    recent = state.setdefault("anomalies", [])
    conditions = {
        "load_limit": (
            power["homeKW"] + power["evKW"] > state["limit"],
            {"kw": round(power["homeKW"] + power["evKW"], 2), "limit": state["limit"]},
        ),
        "away_load": (
            state["mode"] == "away" and power["homeKW"] >= 1.0,
            {"kw": round(power["homeKW"], 2), "limit": 1.0},
        ),
    }
    for code, (active, reading) in conditions.items():
        latest = next((item["at"] for item in recent if item["code"] == code), None)
        if active and (latest is None or now - latest >= ALERT_COOLDOWN):
            recent.insert(0, {"code": code, "at": now, **reading})
    del recent[12:]


def allocate_room_cost(day, watts, ev_kw, cost, savings):
    load = watts | {"ev": ev_kw * 1000}
    total = sum(load.values())
    if not total:
        return
    rooms = day.setdefault("roomCost", {})
    for device, value in load.items():
        if value:
            room = DEVICE_ROOM.get(device, "garage")
            totals = rooms.setdefault(room, {"cost": 0.0, "savings": 0.0})
            totals["cost"] += cost * value / total
            totals["savings"] += savings * value / total


def forecast(state, advance, power):
    sample = state | {"days": {}, "hours": [0.0] * 24, "speed": 1, "trip": None}
    rows = []
    for _ in range(6):
        hour = sample["hour"]
        result = power(sample, hour, 1 / 3600)
        rows.append(
            {
                "hour": hour,
                "solarKW": round(result["solarKW"], 2),
                "gridKW": round(result["gridKW"], 2),
                "evKW": round(result["evKW"], 2),
                "batteryKWh": round(sample["stored"], 2),
            }
        )
        advance(sample, sample["last"] + 3600)
    return rows


def sample_day(initial, step, power):
    """Create an independent trace. Never consult the household database or clock."""
    script = {
        0: ("clear", "balanced", "bedroom", "Sleep"),
        6: ("clear", "balanced", "kitchen", "Morning"),
        9: ("cloudy", "away", "", "Away"),
        15: ("rain", "away", "", "Away"),
        18: ("cloudy", "balanced", "living", "Home"),
        20: ("clear", "balanced", "living", "Evening"),
        23: ("clear", "balanced", "bedroom", "Sleep"),
    }
    draws = {
        "Sleep": {"bed-light": 9, "router": 12},
        "Morning": {"kitchen-light": 24, "hood": 95, "router": 12},
        "Away": {"router": 12},
        "Home": {"lamp-7": 10, "ac-1": 900, "router": 12},
        "Evening": {"lamp-7": 10, "tv": 115, "ac-1": 500, "router": 12},
    }
    state = initial(0, {})
    state.update(enabled=True, schedule=True, start=22, end=7)
    frames = []
    for index in range(48):
        hour = index / 2
        if hour in script:
            weather, mode, room, scene = script[hour]
        state.update(hour=hour, weather=weather, mode=mode, watts=draws[scene])
        reading = power(state, hour, 0.5)
        frames.append(
            dict(
                hour=hour,
                weather=weather,
                mode=mode,
                room=room,
                scene=scene,
                solarKW=round(reading["solarKW"], 2),
                gridKW=round(reading["gridKW"], 2),
                homeKW=round(reading["homeKW"], 2),
                evKW=round(reading["evKW"], 2),
                batteryKWh=round(state["stored"], 2),
                evKWh=round(state["ev"], 2),
            )
        )
        step(state, 0.5)
    return frames
