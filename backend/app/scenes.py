"""Scene strategy. Only confirmed control outcomes count towards progress."""

import asyncio
import logging
import sqlite3
from typing import Literal, Self
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.activity import actor, event, timestamp
from app.device_config import DEVICE_ROOM, DEVICES, ROOMS
from app.domain import CapabilityValue, CommandIntent


class Policy(BaseModel):
    model_config = ConfigDict(
        strict=True, extra="forbid", allow_inf_nan=False, str_strip_whitespace=True
    )


class Action(Policy):
    deviceId: str
    capability: str
    value: CapabilityValue
    delay: int = Field(0, ge=0, le=30)


class Condition(Policy):
    room: str
    metric: Literal["temperature", "humidity"]
    op: Literal[">", "<"]
    value: float


class Scene(Policy):
    id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,64}$")
    name: str = Field(min_length=1, max_length=40)
    english: str = Field(min_length=1, max_length=40)
    room: str
    actions: list[Action] = Field(min_length=1, max_length=32)
    condition: Condition | None = None

    @model_validator(mode="after")
    def check_devices(self) -> Self:
        if self.room and self.room not in ROOMS:
            raise ValueError("Unknown room")
        if self.condition and (
            self.condition.room not in ROOMS
            or self.room
            and self.room != self.condition.room
        ):
            raise ValueError("Check the condition room")
        for action in self.actions:
            cap = DEVICES.get(action.deviceId, {}).get(action.capability)
            if not cap or not cap.accepts(action.value):
                raise ValueError("Unknown device or unsupported action")
            if self.room and self.room != DEVICE_ROOM[action.deviceId]:
                raise ValueError("An action targets another room")
        return self


class RunRequest(Policy):
    deviceIds: list[str] | None = Field(None, max_length=128)


def presets():
    def action(device, value, capability="power"):
        return Action(deviceId=device, capability=capability, value=value)

    def shade(device, value):
        return action(device, value, "opening")

    def scene(key, name, english, room, *actions):
        return Scene(
            id=key, name=name, english=english, room=room, actions=list(actions)
        )

    lights_off = [
        action(d, False)
        for d in ("tv", "lamp-7", "kitchen-light", "guest-light", "bath-light")
    ]
    close = [shade(d, 0) for d, props in DEVICES.items() if "opening" in props]
    return [
        scene(
            "Home",
            "回家",
            "Home",
            "",
            action("lamp-7", True),
            action("outlet", True),
            action("kitchen-light", True),
            shade("shade-living", 70),
        ),
        scene(
            "Away",
            "离家",
            "Away",
            "",
            *lights_off,
            *close,
            action("ac-1", False),
            action("bed-light", False),
            action("outlet", False),
            action("heater", False),
        ),
        scene(
            "Sleep",
            "睡眠",
            "Sleep",
            "",
            *lights_off,
            *close,
            action("bed-light", True),
            action("bed-light", 15, "brightness"),
        ),
        scene(
            "Movie",
            "观影",
            "Movie",
            "living",
            shade("shade-living", 10),
            action("tv", True),
            action("lamp-7", True),
            action("lamp-7", 15, "brightness"),
        ),
        scene(
            "Reading",
            "阅读",
            "Reading",
            "living",
            action("lamp-7", True),
            action("lamp-7", 90, "brightness"),
            action("tv", False),
        ),
        scene(
            "Guests",
            "会客",
            "Guests",
            "living",
            shade("shade-living", 100),
            action("lamp-7", True),
            action("lamp-7", 100, "brightness"),
        ),
        scene(
            "Relax",
            "放松",
            "Relax",
            "living",
            action("lamp-7", True),
            action("lamp-7", 40, "brightness"),
            shade("shade-living", 40),
        ),
        scene(
            "Bedtime",
            "入睡",
            "Bedtime",
            "bedroom",
            shade("shade", 0),
            action("bed-light", False),
        ),
        scene(
            "Wake",
            "起床",
            "Wake up",
            "bedroom",
            shade("shade", 90),
            action("bed-light", True),
            action("bed-light", 80, "brightness"),
        ),
        scene(
            "Night",
            "夜灯",
            "Night",
            "bedroom",
            action("bed-light", True),
            action("bed-light", 10, "brightness"),
        ),
        scene(
            "Focus",
            "专注",
            "Focus",
            "study",
            action("ac-1", "cool", "mode"),
            action("ac-1", 25, "targetTemperature"),
            action("ac-1", True),
            shade("shade-study", 35),
        ),
        scene(
            "Break",
            "休息",
            "Break",
            "study",
            action("ac-1", False),
            shade("shade-study", 10),
        ),
        scene(
            "StudyReading",
            "读书",
            "Reading",
            "study",
            shade("shade-study", 85),
            action("router", True),
        ),
        scene(
            "Cooking",
            "烹饪",
            "Cooking",
            "kitchen",
            action("hood", True),
            action("hood", 3, "speed"),
            action("kitchen-light", True),
        ),
        scene(
            "Ventilation",
            "通风",
            "Ventilation",
            "kitchen",
            action("fan", True),
            action("hood", True),
        ),
        scene(
            "Shower",
            "沐浴",
            "Shower",
            "bath",
            shade("shade-bath", 0),
            action("bath-light", True),
        ),
        scene(
            "Drying",
            "干燥",
            "Drying",
            "bath",
            action("exhaust", True),
            action("dehumidifier", True),
        ),
        scene("Dehumidify", "除湿", "Dehumidify", "bath", action("dehumidifier", True)),
        scene(
            "GuestMode",
            "迎客",
            "Guest",
            "guest",
            shade("shade-guest", 70),
            action("guest-light", True),
        ),
        scene(
            "GuestSleep",
            "安睡",
            "Sleep",
            "guest",
            shade("shade-guest", 0),
            action("guest-light", False),
        ),
        scene(
            "Vacant",
            "空置",
            "Vacant",
            "guest",
            shade("shade-guest", 50),
            action("guest-light", False),
        ),
    ]


class SceneStrategy:
    def __init__(self, store, manual, climate):
        self.store = store
        self.manual = manual
        self.climate = climate
        self.scenes = {s.id: s for s in presets()}
        for item in store.policy("scenes", []):
            scene = Scene.model_validate(item)
            self.scenes[scene.id] = scene
        self.runs = store.policy("runs", [])
        self.task = None

    def private(self, username: str):
        return self.store.policy("presets:" + username, {})

    def available(self, username: str):
        return {
            **self.scenes,
            **{
                key: Scene.model_validate(value)
                for key, value in self.private(username).items()
            },
        }

    def save(self, scene: Scene, username: str):
        personal = self.private(username)
        personal[scene.id] = scene.model_dump()
        self.store.persist("presets:" + username, personal)

    def _persist(self, run):
        self.store.persist(
            "runs",
            self.runs,
            event(
                "scene",
                run["status"],
                run["room"],
                f"场景 · {run['name']}",
                f"Scene · {run['english']}",
                runId=run["id"],
                actor=run.get("actor", "system"),
            ),
        )

    def recover(self):
        pending = [run for run in self.runs if run["status"] == "pending"]
        if pending:
            self.task = asyncio.create_task(self._settle_interrupted(pending))

    async def _settle_interrupted(self, runs):
        # Only Control may decide the outcome of an accepted command. On restart
        # it waits out outstanding deadlines without sending anything twice.
        for run in runs:
            for action in run["actions"]:
                if action["status"] in {"waiting", "pending"}:
                    while (
                        record := self.store.get_command(action["requestId"])
                    ) and record.status == "pending":
                        await asyncio.sleep(0.05)
            self._complete(run)

    def _complete(self, run):
        for action in run["actions"]:
            if action["status"] in {"waiting", "pending"}:
                record = self.store.get_command(action["requestId"])
                action["status"] = (
                    record.status.value
                    if record and record.status != "pending"
                    else "rejected"
                )
        outcomes = {a["status"] for a in run["actions"]}
        if outcomes == {"succeeded"}:
            run["status"] = "succeeded"
        elif outcomes == {"skipped"}:
            run["status"] = "skipped"
        elif "succeeded" in outcomes:
            run["status"] = "partial"
        else:
            run["status"] = "failed"
        self._persist(run)

    def start(self, scene: Scene, devices: list[str] | None):
        if self.task and not self.task.done():
            raise ValueError("A scene is already running")
        run = {
            "id": uuid4().hex,
            "sceneId": scene.id,
            "actor": actor.get(),
            "room": scene.room,
            "name": scene.name,
            "english": scene.english,
            "status": "pending",
            "time": timestamp(),
            "actions": [],
        }
        allowed = not scene.condition or self.climate.matches(scene.condition)
        for action in scene.actions:
            skip = not allowed or devices is not None and action.deviceId not in devices
            run["actions"].append(
                dict(
                    **action.model_dump(),
                    status="skipped" if skip else "waiting",
                    requestId=uuid4().hex,
                )
            )
        self.runs = [run, *self.runs[:19]]
        if all(a["status"] == "skipped" for a in run["actions"]):
            self._complete(run)
        else:
            self._persist(run)
            self.task = asyncio.create_task(self._execute(run))
        return run

    def take_over(self, device: str) -> None:
        """An explicit user command supersedes queued actions for that appliance."""
        if not self.runs or self.runs[0]["status"] != "pending":
            return
        for action in self.runs[0]["actions"]:
            if action["status"] == "waiting" and action["deviceId"] == device:
                action["status"] = "skipped"

    async def _execute(self, run):
        try:
            for action in run["actions"]:
                if action["status"] == "skipped":
                    continue
                for _ in range(action["delay"] * 10):
                    if action["status"] == "skipped":
                        break
                    await asyncio.sleep(0.1)
                if action["status"] == "skipped":
                    continue
                device = action["deviceId"]
                intent = CommandIntent(
                    action["requestId"], action["capability"], action["value"]
                )
                try:
                    self.manual.submit(device, intent)
                except ValueError:
                    action["status"] = "rejected"
                    continue
                self.climate.hold(device)
                action["status"] = "pending"
                self.store.persist("runs", self.runs)
                while (
                    record := self.store.get_command(intent.request_id)
                ).status == "pending":
                    await asyncio.sleep(0.05)
                action["status"] = record.status.value
        except sqlite3.Error:
            logging.exception("Scene execution interrupted")
            await self._settle_interrupted([run])
            return
        self._complete(run)

    async def stop(self):
        if self.task:
            self.task.cancel()
            await asyncio.gather(self.task, return_exceptions=True)
