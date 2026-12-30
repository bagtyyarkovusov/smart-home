"""Household simulation. Positive grid power is import, positive battery is supply."""

from math import cos, pi, sin
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.device_config import DEVICE_ROOM
from app.energy_insights import allocate_room_cost

RATINGS = {
    "tv": 115,
    "outlet": 80,
    "vacuum": 45,
    "hood": 210,
    "fan": 55,
    "ac-1": 1200,
    "heater": 1800,
    "router": 12,
    "humidifier": 34,
    "dehumidifier": 340,
    "exhaust": 36,
    "lamp-7": 12,
    "kitchen-light": 24,
    "bath-light": 18,
    "balcony-light": 12,
    "guest-light": 20,
    "bed-light": 9,
}
WEATHER = {"clear": 1, "cloudy": 0.55, "rain": 0.2, "overcast": 0.32}
CAPACITY = 13.5
EV_CAPACITY = 60
CEILING = 0.95 * CAPACITY
EFFICIENCY = 0.90
DOOR_SECONDS = 3
TRAVEL_SECONDS = {"arriving": 9, "reversing": 4, "pulling-away": 3}


class Settings(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", allow_inf_nan=False)
    hour: float = Field(12, ge=0, lt=24)
    speed: int = Field(1, ge=1, le=3600)
    season: Literal["spring", "summer", "autumn", "winter"] = "summer"
    weather: Literal["clear", "cloudy", "rain", "overcast"] = "clear"
    orientation: Literal["south", "east", "west", "north"] = "south"
    peak: float = Field(6, ge=0, le=30)
    price: float = Field(0.60, ge=0, le=20)
    limit: float = Field(10, ge=0.1, le=50)
    reserve: int = Field(20, ge=20, le=90)
    mode: Literal["balanced", "eco", "solar", "battery-saver", "away", "backup"] = (
        "balanced"
    )
    obstructed: bool = False
    fault: bool = False
    enabled: bool = False
    solarOnly: bool = False
    schedule: bool = False
    start: int = Field(22, ge=0, le=23)
    end: int = Field(7, ge=0, le=23)
    target: int = Field(80, ge=10, le=100)
    charger: float = Field(7, ge=1, le=7)
    comingHome: bool = False


class Change(Settings):
    door: Literal["open", "close", "stop"] | None = None
    vehicle: Literal["arrive", "depart"] | None = None


RESIDENT = {
    "mode",
    "enabled",
    "solarOnly",
    "schedule",
    "start",
    "end",
    "target",
    "charger",
    "comingHome",
    "door",
    "vehicle",
}


def device_watts(snapshot):
    result = {}
    for device in DEVICE_ROOM:
        values = {s["capability"]: s["value"] for s in snapshot(device)["states"]}
        draw = 1 if device == "presence" else 0
        if values.get("power"):
            draw = RATINGS.get(device, 60) * values.get("brightness", 100) / 100
            if device == "hood":
                draw *= values["speed"] / 3
            if device == "ac-1":
                draw = {"fan": 60, "dry": 550, "cool": 1200}[values["mode"]]
                if values["mode"] == "cool":
                    draw += (24 - values["targetTemperature"]) * 60
        result[device] = round(draw, 2)
    return result


def initial(now, watts):
    return dict(
        **Settings().model_dump(),
        last=now,
        day=1,
        watts=watts,
        position=0,
        motion=0,
        parked=True,
        trip=None,
        stored=CAPACITY * 0.6,
        ev=EV_CAPACITY * 0.42,
        days={},
        hours=[0.0] * 24,
    )


def solar(s, hour):
    # Educational day-length profile, independent of any real latitude.
    hours, yield_factor = {
        "spring": (12, 0.90),
        "summer": (12, 1),
        "autumn": (11, 0.80),
        "winter": (9, 0.60),
    }[s["season"]]
    start = 12 - hours / 2
    if not start < hour < start + hours:
        return 0.0
    angle = (hour - start) * pi / hours
    aspect = {
        "south": 1,
        "north": 0.45,
        "east": 0.72 + 0.28 * cos(angle),
        "west": 0.72 - 0.28 * cos(angle),
    }[s["orientation"]]
    return yield_factor * s["peak"] * WEATHER[s["weather"]] * sin(angle) * aspect


def in_window(s, hour):
    start, end = s["start"], s["end"]
    return start <= hour < end if start < end else hour >= start or hour < end


def power(s, hour, dt):
    """Limit average power over a step to available capacity and energy."""
    pv = solar(s, hour)
    home = sum(s["watts"].values()) / 1000
    charge = 0.0
    mode = s["mode"]
    if (
        s["enabled"]
        and s["parked"]
        and mode != "away"
        and (not s["schedule"] or in_window(s, hour))
    ):
        charge = min(
            s["charger"],
            max(0, s["limit"] - home),
            max(0, EV_CAPACITY * s["target"] / 100 - s["ev"]) / dt,
        )
        if s["solarOnly"] or mode == "solar":
            charge = min(charge, max(0, pv - home))
        if mode == "eco":
            charge = min(charge, 3)
    net = home + charge - pv
    floor = max(s["reserve"], {"battery-saver": 60, "backup": 95}.get(mode, 20))
    available = max(0, s["stored"] - CAPACITY * floor / 100)
    # Away mode still serves the house. EV loads never drain backup power.
    if net > 0:
        discharge = min(net, 5, available / dt)
        if mode == "eco":
            discharge = min(discharge, max(0, home - pv))
    else:
        discharge = -min(-net, 5, max(0, CEILING - s["stored"]) / (EFFICIENCY * dt))
    return dict(
        solarKW=pv,
        homeKW=home,
        evKW=charge,
        batteryKW=discharge,
        gridKW=net - discharge,
    )


def accumulate(s, dt):
    p = power(s, s["hour"] + dt / 2, dt)
    battery = p["batteryKW"]
    s["stored"] -= battery * dt * (EFFICIENCY if battery < 0 else 1)
    s["ev"] += p["evKW"] * dt
    usage = (p["homeKW"] + p["evKW"]) * dt
    cost = max(0, p["gridKW"]) * s["price"] * dt
    day = s["days"].setdefault(
        str(s["day"]), dict(usage=0, solar=0, cost=0, savings=0, devices={}, rooms={})
    )
    day["usage"] += usage
    day["solar"] += p["solarKW"] * dt
    day["cost"] += cost
    day["savings"] += usage * s["price"] - cost
    s["hours"][int(s["hour"])] += usage
    allocate_room_cost(day, s["watts"], p["evKW"], cost, usage * s["price"] - cost)
    for device, watts in (s["watts"] | {"ev": p["evKW"] * 1000}).items():
        if watts:
            for group, key in (
                ("devices", device),
                ("rooms", DEVICE_ROOM.get(device, "garage")),
            ):
                day[group][key] = day[group].get(key, 0) + watts * dt / 1000


def advance(s, now):
    elapsed = max(0, now - s["last"])
    s["last"] = now
    s["position"] = max(0, min(1, s["position"] + s["motion"] * elapsed / DOOR_SECONDS))
    if s["position"] in (0, 1):
        s["motion"] = 0
    # Bound work after long offline intervals to one rolling history window.
    remaining = min(30 * 86400, elapsed * s["speed"])
    day_seconds = s["hour"] * 3600
    while remaining > 0:
        step = min(remaining, 300, 3600 - day_seconds % 3600)
        accumulate(s, step / 3600)
        remaining -= step
        day_seconds += step
        s["hour"] = day_seconds / 3600
        if s["hour"] >= 24:
            day_seconds = 0
            s["hour"] = 0
            s["day"] += 1
            s["days"].pop(str(s["day"] - 30), None)
            s["hours"] = [0.0] * 24

    return advance_vehicle(s, elapsed)


def advance_vehicle(s, elapsed):
    trip = s.setdefault("trip", None)
    if not trip or s["obstructed"] or s["fault"]:
        return None
    while elapsed >= TRAVEL_SECONDS[trip["phase"]] - trip["elapsed"]:
        elapsed -= TRAVEL_SECONDS[trip["phase"]] - trip["elapsed"]
        if trip["phase"] == "reversing":
            trip.update(phase="pulling-away", elapsed=0)
            continue
        s["trip"] = None
        s["parked"] = trip["phase"] == "arriving"
        return trip["homeActor"] if s["parked"] else None
    trip["elapsed"] += elapsed
    return None


def apply(s, patch, actor):
    door = patch.pop("door", None)
    vehicle = patch.pop("vehicle", None)
    s.update(patch)
    if s["schedule"] and s["start"] == s["end"]:
        raise ValueError("invalid_schedule")
    if s["fault"]:
        s["motion"] = 0
    if s["obstructed"] and s["motion"] < 0:
        s["motion"] = 1
    if s["trip"] and (vehicle or door == "close" or patch.get("enabled")):
        raise ValueError("vehicle_in_transit")
    if door:
        if (s["fault"] and door != "stop") or (door == "close" and s["obstructed"]):
            raise ValueError("blocked")
        s["motion"] = {
            "open": int(s["position"] < 1),
            "close": -int(s["position"] > 0),
            "stop": 0,
        }[door]
    if vehicle:
        if s["fault"] or s["obstructed"] or s["motion"] or s["position"] != 1:
            raise ValueError("open_first")
        if s["parked"] == (vehicle == "arrive"):
            raise ValueError("vehicle_changed")
        if vehicle == "depart" and s["enabled"]:
            raise ValueError("unplug_first")
        s["parked"] = False
        s["trip"] = {
            "phase": "arriving" if vehicle == "arrive" else "reversing",
            "elapsed": 0,
            "homeActor": actor if vehicle == "arrive" and s["comingHome"] else None,
        }
    if not s["parked"] and s["enabled"]:
        raise ValueError("no_vehicle")


def view(s):
    p = power(s, s["hour"], 1 / 3600)
    trip = s["trip"]
    phase = trip["phase"] if trip else "parked" if s["parked"] else "away"
    return {key: s[key] for key in Settings.model_fields} | {
        "day": s["day"],
        "hours": s["hours"],
        "days": s["days"],
        "watts": s["watts"],
        **{key: round(value, 5) for key, value in p.items()},
        "batteryPct": round(s["stored"] * 100 / CAPACITY, 2),
        "evPct": round(s["ev"] * 100 / EV_CAPACITY, 2),
        "garage": dict(
            open=s["position"] == 1 and not s["motion"],
            parked=s["parked"],
            connected=s["enabled"] and s["parked"],
            vehiclePhase=phase,
            vehicleProgress=trip["elapsed"] / TRAVEL_SECONDS[phase] if trip else 0,
            vehiclePaused=bool(trip and (s["fault"] or s["obstructed"])),
            position=s["position"],
            motion=s["motion"],
            charging=p["evKW"] > 1e-6,
            inWindow=in_window(s, s["hour"]),
            obstructed=s["obstructed"],
        ),
    }
