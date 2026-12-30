"""Accelerated E1 room simulator and seasonal Strategy, one tick every two seconds."""

import asyncio
import logging
import sqlite3
from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import uuid4

from pydantic import Field

from app.activity import event, timestamp
from app.device_config import DEVICE_ROOM, ROOMS
from app.domain import CommandIntent
from app.scenes import Condition, Policy


class ClimateChange(Policy):
    temperature: float = Field(25, ge=5, le=45)
    humidity: float = Field(50, ge=0, le=100)
    outdoor: float = Field(32, ge=-40, le=55)
    season: Literal["summer", "winter", "spring", "autumn"] = "summer"
    auto: bool = False
    humidityTarget: int = Field(55, ge=35, le=70)
    offline: bool = False
    overrideMinutes: int = Field(0, ge=0, le=120)


def seasonal_target(season, outdoor):
    if season == "summer":
        return max(24, min(28, round(24 + (outdoor - 28) / 3)))
    if season == "winter":
        return max(18, min(22, round(20 - outdoor / 5)))
    return max(18, min(26, round(outdoor)))


def fresh(room):
    return not room["offline"] and datetime.now(UTC) - datetime.fromisoformat(
        room["updatedAt"]
    ) < timedelta(seconds=15)


def initial():
    settings = ClimateChange().model_dump(exclude={"overrideMinutes"})
    return dict(
        **settings,
        updatedAt=timestamp(),
        overrideUntil=None,
        reason="手动模式",
        reasonEn="Manual control",
        history=[],
        target=seasonal_target(settings["season"], settings["outdoor"]),
    )


def approach(current, target, rate):
    return round(current + max(-rate, min(rate, target - current)), 1)


def advance(data, values):
    """Apply confirmed appliance effects, then emit a simulated sensor report."""
    temperature = data["temperature"]
    humidity = data["humidity"]
    ac = values.get("ac-1", {})
    ventilating = any(
        values.get(k, {}).get("power") for k in ("fan", "hood", "exhaust")
    )
    if ac.get("power") and ac.get("mode") == "cool":
        temperature = approach(
            temperature, min(temperature, ac["targetTemperature"]), 0.6
        )
    elif values.get("heater", {}).get("power"):
        temperature = approach(temperature, max(temperature, data["target"]), 0.5)
    elif ventilating or ac.get("power") and ac.get("mode") == "fan":
        temperature = approach(temperature, max(5, min(45, data["outdoor"])), 0.3)

    if (
        values.get("dehumidifier", {}).get("power")
        or ac.get("power")
        and ac.get("mode") == "dry"
    ):
        humidity = approach(humidity, min(humidity, 30), 3)
    elif values.get("humidifier", {}).get("power"):
        humidity = approach(humidity, max(humidity, 80), 2)
    elif ventilating:
        humidity = approach(humidity, 50, 1.5)
    data.update(temperature=temperature, humidity=humidity, updatedAt=timestamp())


def recommendations(room, data, values):
    """1 °C gap between starting and stopping, depending on confirmed power."""
    wants = {}
    target = data["target"]
    humidity_target = data.get("effectiveHumidityTarget", data["humidityTarget"])
    temperature = data["temperature"]
    humidity = data["humidity"]

    def switch(device, metric, high, low):
        if device in values:
            wants[device] = {
                "power": metric > low if values[device]["power"] else metric >= high
            }

    switch("dehumidifier", humidity, humidity_target + 5, humidity_target)
    switch("humidifier", -humidity, 5 - humidity_target, -humidity_target)
    switch("exhaust", humidity, humidity_target + 15, humidity_target + 5)
    if room == "study":
        ac = values["ac-1"]
        if data["season"] == "summer":
            switch("ac-1", temperature, target + 1, target)
            wants["ac-1"].update(mode="cool", targetTemperature=target)
            wants["heater"] = {"power": False}
        elif data["season"] == "winter":
            wants["ac-1"] = {"power": False}
            switch("heater", -temperature, 1 - target, -target)
        else:
            wants["ac-1"] = {"power": False}
            wants["heater"] = {"power": False}
        # Never start opposed appliances together, including during a season change.
        if ac["power"]:
            wants["heater"]["power"] = False
        if values["heater"]["power"]:
            wants["ac-1"]["power"] = False
    if room == "kitchen":
        wants["fan"] = {"power": humidity > humidity_target + 5}
    return wants


class ClimateStrategy:
    def __init__(self, store, manual, *, comfort_target=None):
        self.comfort_target = comfort_target
        self.store = store
        self.manual = manual
        saved = store.policy("climate", {})
        self.rooms = {room: saved.get(room) or initial() for room in ROOMS}
        self.pending = {}
        self.task = None

    def matches(self, condition: Condition):
        data = self.rooms[condition.room]
        if not fresh(data):
            return False
        measured = data[condition.metric]
        return (
            measured > condition.value
            if condition.op == ">"
            else measured < condition.value
        )

    def hold(self, device):
        if device in {"ac-1", "heater", "dehumidifier", "humidifier", "exhaust", "fan"}:
            room = DEVICE_ROOM[device]
            if self.rooms[room]["auto"]:
                self.change(room, ClimateChange(overrideMinutes=15))

    def change(self, room, patch):
        data = self.rooms[room]
        changes = patch.model_dump(exclude_unset=True)
        minutes = changes.pop("overrideMinutes", None)
        if minutes is not None:
            data["overrideUntil"] = (
                (datetime.now(UTC) + timedelta(minutes=minutes)).isoformat()
                if minutes
                else None
            )
        if changes.get("auto") is False:
            data["overrideUntil"] = None
        data.update(changes)
        if not data["offline"]:
            data["updatedAt"] = timestamp()
        self._evaluate(room)
        self.store.persist(
            "climate",
            self.rooms,
            event(
                "climate",
                "offline"
                if data["offline"]
                else "override"
                if data["overrideUntil"]
                else "updated",
                room,
                data["reason"],
                data["reasonEn"],
            ),
        )
        return data

    def _values(self, room):
        return {
            device: {
                s.capability: s.value for s in self.store.get_device_states(device)
            }
            for device in ROOMS[room]
            if device
            in {
                "ac-1",
                "heater",
                "dehumidifier",
                "humidifier",
                "exhaust",
                "hood",
                "fan",
            }
        }

    def _evaluate(self, room, tick=False):
        data = self.rooms[room]
        agreed = self.comfort_target(room) if self.comfort_target else None
        data["target"] = (
            agreed["temperature"]
            if agreed
            else seasonal_target(data["season"], data["outdoor"])
        )
        data["effectiveHumidityTarget"] = (
            agreed["humidity"] if agreed else data["humidityTarget"]
        )
        if data["overrideUntil"] and datetime.fromisoformat(
            data["overrideUntil"]
        ) <= datetime.now(UTC):
            data["overrideUntil"] = None
        if data["offline"]:
            data.update(
                reason="传感器离线，暂停自动调控",
                reasonEn="Sensor offline. Automation paused.",
            )
            return
        values = self._values(room)
        if tick:
            advance(data, values)
        data["history"] = [
            *data["history"][-59:],
            {
                "time": data["updatedAt"],
                "temperature": data["temperature"],
                "humidity": data["humidity"],
            },
        ]
        if not data["auto"] or data["overrideUntil"]:
            if data["overrideUntil"]:
                data.update(
                    reason="手动接管，暂停自动调控",
                    reasonEn="Temporary manual override.",
                )
            else:
                data.update(reason="手动模式", reasonEn="Manual control")
            return
        if data["season"] in ("spring", "autumn"):
            zh, en = "优先自然通风", "Prefer natural ventilation"
        else:
            zh, en = "根据季节及室外温度调控", "Seasonal and outdoor adjustment"
        if agreed:
            zh, en = "住户共同舒适目标", "Shared comfort targets"
        targets = f"{data['target']} °C · {data['effectiveHumidityTarget']}%"
        data.update(reason=f"{zh} · {targets}", reasonEn=f"{en} · {targets}")
        for device, desired in recommendations(room, data, values).items():
            for key, value in desired.items():
                if values[device][key] == value:
                    continue
                index = device, key
                last = self.pending.get(index)
                if last and self.store.get_command(last).status == "pending":
                    continue
                intent = CommandIntent(uuid4().hex, key, value)
                self.manual.submit(device, intent)
                self.pending[index] = intent.request_id
                cause = f"{data['temperature']} °C / {data['humidity']}% → {targets}"
                self.store.record(
                    event(
                        "climate",
                        "automatic",
                        room,
                        f"{zh} · {cause}",
                        f"{en} · {cause}",
                        deviceId=device,
                        requestId=intent.request_id,
                        capability=key,
                        value=value,
                    )
                )

    async def _loop(self):
        while True:
            await asyncio.sleep(2)
            try:
                for room in self.rooms:
                    self._evaluate(room, tick=True)
                self.store.persist("climate", self.rooms)
            except (sqlite3.Error, ValueError):
                logging.exception("Climate tick failed; retrying on next reading")

    def start(self):
        self.task = asyncio.create_task(self._loop())

    async def stop(self):
        if self.task:
            self.task.cancel()
            await asyncio.gather(self.task, return_exceptions=True)
