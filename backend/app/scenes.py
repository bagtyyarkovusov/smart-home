"""Scene strategy. Only confirmed control outcomes count towards progress."""

import asyncio
import logging
import sqlite3
from datetime import UTC, datetime
from typing import Literal, Self
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.activity import actor, event, timestamp
from app.auth import account_enabled
from app.device_config import DEVICE_ROOM, DEVICES, ROOMS
from app.domain import CapabilityValue, CommandIntent
from app.presets import PresetBook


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

    def simulates_sensor(self):
        return any(a.capability == "occupied" for a in self.actions)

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


class RestoreRequest(RunRequest):
    confirm: Literal[True]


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
        for d in (
            "tv",
            "lamp-7",
            "kitchen-light",
            "guest-light",
            "bath-light",
            "balcony-light",
        )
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
            "BalconyEvening",
            "阳台夜景",
            "Balcony Evening",
            "balcony",
            action("balcony-light", 55, "brightness"),
            action("balcony-light", True),
            shade("shade-balcony", 90),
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


class SceneBusy(ValueError):
    """Another scene currently owns the appliance queue."""


class SceneStrategy:
    def __init__(self, store, manual, climate):
        self.store = store
        self.manual = manual
        self.climate = climate
        self.scenes = {s.id: s for s in presets()}
        for item in store.policy("scenes", []):
            scene = Scene.model_validate(item)
            self.scenes[scene.id] = scene
        self.book = PresetBook(store)
        self.runs = store.policy("runs", [])
        self.task = None
        self.scheduler = None

    def find(self, owner, scene_id):
        if item := self.book.personal(owner).get(scene_id):
            return Scene.model_validate(item)
        return self.scenes.get(scene_id)

    def snapshot(self, owner):
        personal = self.book.personal(owner)
        return {
            "scenes": [*self.scenes.values(), *personal.values()],
            "personal": list(personal),
            "schedules": self.book.schedules(owner),
            "favorites": self.book.favorites(owner),
            "runs": [run for run in self.runs if run.get("owner", "admin") == owner],
        }

    def save(self, scene: Scene):
        updated = {**self.scenes, scene.id: scene}
        self.store.persist("scenes", [s.model_dump() for s in updated.values()])
        self.scenes = updated

    def _persist(self, run):
        personal = run["sceneId"] in self.book.personal(run.get("owner"))
        self.store.persist(
            "runs",
            self.runs,
            event(
                "scene",
                run["status"],
                run["room"],
                "个人场景" if personal else f"场景 · {run['name']}",
                "Personal scene" if personal else f"Scene · {run['english']}",
                runId=run["id"],
                actor=run.get("owner") or "system",
            ),
        )

    async def _schedule(self):
        while True:
            try:
                due = self.book.claim_due(
                    datetime.now(UTC), ready=not self.task or self.task.done()
                )
                if due:
                    owner, key, devices = due
                    scene = self.find(owner, key)
                    if (
                        scene
                        and account_enabled(self.store, owner)
                        and not scene.simulates_sensor()
                    ):
                        self.start(scene, devices, owner, scheduled=True)
            except (ValueError, sqlite3.Error):
                logging.exception("Scheduled scene interrupted")
            await asyncio.sleep(1)

    def recover(self):
        self.scheduler = asyncio.create_task(self._schedule())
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
        if not run.get("restoring"):
            before = {}
            for action in run["actions"]:
                if action["status"] == "succeeded" and "previous" in action:
                    key = action["deviceId"], action["capability"]
                    before.setdefault(key, action["previous"])
            run["restore"] = [
                {"deviceId": device, "capability": cap, "value": value}
                for (device, cap), value in reversed(before.items())
            ]
        self._persist(run)

    def restore(self, owner, run_id, devices):
        last = next((r for r in self.runs if r.get("owner") == owner), None)
        if not last or last["id"] != run_id or not last.get("restore"):
            raise ValueError("No previous settings available for this run")
        seen = set()
        for action in reversed(last["actions"]):
            key = (action["deviceId"], action["capability"])
            if action["status"] != "succeeded" or key in seen:
                continue
            seen.add(key)
            if self._value(*key) != action["value"]:
                raise ValueError("Settings have changed since this run")
        scene = Scene(
            id=last["sceneId"],
            room=last["room"],
            name="恢复上次设置",
            english="Restore settings",
            actions=last["restore"],
        )
        return self.start(scene, devices, owner, restoring=True)

    def _value(self, device, capability):
        return next(
            state.value
            for state in self.store.get_device_states(device)
            if state.capability == capability
        )

    def start(
        self,
        scene: Scene,
        devices: list[str] | None,
        owner: str,
        *,
        restoring=False,
        scheduled=False,
        run_id=None,
        authorize=None,
    ):
        if run_id and (
            previous := next((r for r in self.runs if r["id"] == run_id), None)
        ):
            return previous
        if self.task and not self.task.done():
            raise SceneBusy("A scene is already running")
        run = {
            "id": run_id or uuid4().hex,
            "sceneId": scene.id,
            "owner": owner,
            "restoring": restoring,
            "scheduled": scheduled,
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
        previous_runs = self.runs
        self.runs = [run, *previous_runs[:19]]
        skipped = all(a["status"] == "skipped" for a in run["actions"])
        try:
            if skipped:
                self._complete(run)
            else:
                self._persist(run)
        except sqlite3.Error:
            self.runs = previous_runs
            raise
        if not skipped:
            self.task = asyncio.create_task(self._execute(run, authorize))
        return run

    def take_over(self, device: str) -> None:
        """An explicit user command supersedes queued actions for that appliance."""
        if not self.runs or self.runs[0]["status"] != "pending":
            return
        for action in self.runs[0]["actions"]:
            if action["status"] == "waiting" and action["deviceId"] == device:
                action["status"] = "skipped"

    async def _execute(self, run, authorize=None):
        try:
            for action in run["actions"]:
                if action["status"] == "skipped":
                    continue
                for _ in range(action["delay"] * 10):
                    if action["status"] == "skipped" or (
                        authorize is not None and not authorize()
                    ):
                        break
                    await asyncio.sleep(0.1)
                if authorize is not None and not authorize():
                    break
                if action["status"] == "skipped":
                    continue
                device = action["deviceId"]
                action["previous"] = self._value(device, action["capability"])
                intent = CommandIntent(
                    action["requestId"], action["capability"], action["value"]
                )
                try:
                    actor_token = actor.set(run.get("owner") or "system")
                    try:
                        self.manual.submit(device, intent)
                    finally:
                        actor.reset(actor_token)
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
        for task in (self.scheduler, self.task):
            if task:
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
