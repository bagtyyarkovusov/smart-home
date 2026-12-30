"""Time-limited access to a fixed set of household devices."""

import asyncio
import hashlib
import re
import secrets
import sqlite3
import time
from contextlib import closing
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.device_config import DEVICE_ROOM, DEVICES

GUEST_PREFIX = "guest."
SAFE_CAPABILITIES = {
    "power",
    "brightness",
    "opening",
    "mode",
    "targetTemperature",
    "speed",
}
# Share only the rooms in the room controls. Higher-impact household controls
# such as presence, the router, security and garage always require a resident.
SHAREABLE_ROOMS = {"living", "kitchen", "study", "bedroom", "bath", "guest"}
SHAREABLE = {
    key: room
    for key, room in DEVICE_ROOM.items()
    if room in SHAREABLE_ROOMS
    and key != "router"
    and set(DEVICES[key]) <= SAFE_CAPABILITIES
}
DEVICE_PATH = re.compile(r"/api/devices/([^/]+)/(state|history|commands)(/.*)?")
SCENE_PATH = re.compile(r"/api/scenes/[A-Za-z0-9_-]{1,64}/run")


class NewGrant(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", str_strip_whitespace=True)

    label: str = Field(min_length=1, max_length=48)
    minutes: int = Field(ge=1, le=10080)
    rooms: list[str] = Field(max_length=24)
    devices: list[str] = Field(max_length=128)
    actions: list[Literal["control", "history", "scenes"]] = Field(max_length=3)


@dataclass(frozen=True)
class GuestGrant:
    username: str
    label: str
    expires: float
    rooms: frozenset[str]
    devices: frozenset[str]
    actions: frozenset[str]
    revoked: asyncio.Event

    @property
    def valid(self):
        return not self.revoked.is_set() and time.time() < self.expires

    def view(self):
        return {
            "username": self.username,
            "label": self.label,
            "expiresAt": datetime.fromtimestamp(self.expires, UTC).isoformat(),
            "rooms": sorted(self.rooms),
            "devices": sorted(self.devices),
            "actions": sorted(self.actions),
            "status": "revoked"
            if self.revoked.is_set()
            else "active"
            if self.valid
            else "expired",
        }

    def allows(self, method, path):
        if not self.valid:
            return False
        if method == "GET" and path == "/api/home":
            return True
        if method == "POST" and "scenes" in self.actions and SCENE_PATH.fullmatch(path):
            return True
        match = DEVICE_PATH.fullmatch(path)
        if not match:
            return False
        device, operation, tail = match.groups()
        return device in self.devices and (
            (method == "GET" and operation == "state" and not tail)
            or (
                method == "GET"
                and operation == "history"
                and not tail
                and "history" in self.actions
            )
            or (
                operation == "commands"
                and "control" in self.actions
                and (
                    (method == "POST" and not tail) or (method == "GET" and bool(tail))
                )
            )
        )

    def allows_scene(self, scene):
        return (
            "scenes" in self.actions
            and not scene.simulates_sensor()
            and (
                not scene.room
                or scene.room in {SHAREABLE[d] for d in self.devices if d in SHAREABLE}
            )
            and (not scene.condition or scene.condition.room in self.rooms)
            and all(action.deviceId in self.devices for action in scene.actions)
        )


def public_state(state):
    return {key: value for key, value in state.items() if key != "revision"}


def guest_snapshot(snapshot):
    return {
        **snapshot,
        "states": [
            dict(public_state(state), revision=0) for state in snapshot["states"]
        ],
    }


class GuestBook:
    def __init__(self, app: FastAPI, store, *, demo: bool, enabled: bool):
        self.database_path = store.database_path
        self.demo = demo
        self.enabled = enabled
        self.records = {}
        self.verifiers = {}
        with closing(self.connect()) as db, db:
            db.execute("""CREATE TABLE IF NOT EXISTS guest_grants (
                demo INTEGER NOT NULL, username TEXT NOT NULL,
                expires REAL NOT NULL, label TEXT NOT NULL, verifier BLOB NOT NULL,
                rooms TEXT NOT NULL, devices TEXT NOT NULL, actions TEXT NOT NULL,
                revoked INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (demo, username)
            )""")
            rows = db.execute(
                """SELECT username, label, expires, rooms, devices, actions,
                       revoked, verifier FROM guest_grants
                   WHERE demo=? ORDER BY rowid""",
                (demo,),
            )
            for (
                name,
                label,
                expires,
                rooms,
                devices,
                actions,
                revoked,
                verifier,
            ) in rows:
                flag = asyncio.Event()
                if revoked:
                    flag.set()
                self.records[name] = GuestGrant(
                    name,
                    label,
                    expires,
                    frozenset(rooms.split()),
                    frozenset(devices.split()) & SHAREABLE.keys(),
                    frozenset(actions.split()),
                    flag,
                )
                self.verifiers[name] = verifier

        app.add_api_route("/api/guests", self.list, methods=["GET"])
        app.add_api_route("/api/guests", self.create, methods=["POST"], status_code=201)
        app.add_api_route("/api/guests/options", self.options, methods=["GET"])
        app.add_api_route("/api/guests/{username}", self.revoke, methods=["DELETE"])

    def connect(self):
        return sqlite3.connect(self.database_path)

    async def options(self):
        return {"rooms": sorted(SHAREABLE_ROOMS), "devices": SHAREABLE}

    async def list(self):
        return [record.view() for record in reversed(self.records.values())]

    async def create(self, data: NewGrant):
        if not self.enabled:
            raise HTTPException(403, "Configure authenticated sessions first")
        rooms, selected, actions = map(
            frozenset, (data.rooms, data.devices, data.actions)
        )
        if not rooms <= SHAREABLE_ROOMS or not selected <= SHAREABLE.keys():
            raise HTTPException(422, "Choose shareable rooms or devices")
        devices = selected | {
            device for device, room in SHAREABLE.items() if room in rooms
        }
        if not devices:
            raise HTTPException(422, "Choose at least one device")
        # Scene execution also writes devices and must be explicitly authorized.
        if "scenes" in actions and "control" not in actions:
            raise HTTPException(422, "Scene execution requires device control")
        name = GUEST_PREFIX + secrets.token_hex(8)
        secret = secrets.token_urlsafe(24)
        verifier = hashlib.sha256(secret.encode()).digest()
        record = GuestGrant(
            name,
            data.label,
            time.time() + data.minutes * 60,
            rooms,
            devices,
            actions,
            asyncio.Event(),
        )
        with closing(self.connect()) as db, db:
            db.execute(
                "INSERT INTO guest_grants VALUES (?,?,?,?,?,?,?,?,0)",
                (
                    self.demo,
                    name,
                    record.expires,
                    data.label,
                    verifier,
                    " ".join(sorted(rooms)),
                    " ".join(sorted(devices)),
                    " ".join(sorted(actions)),
                ),
            )
        self.records[name] = record
        self.verifiers[name] = verifier
        return {
            "grant": record.view(),
            "credentials": {"username": name, "password": secret},
        }

    async def revoke(self, username: str):
        if username not in self.records:
            raise HTTPException(404, "Unknown guest grant")
        with closing(self.connect()) as db, db:
            db.execute(
                "UPDATE guest_grants SET revoked=1 WHERE demo=? AND username=?",
                (self.demo, username),
            )
        record = self.records[username]
        record.revoked.set()
        return record.view()

    def authenticate(self, name: str, password: str):
        record = self.records.get(name)
        digest = hashlib.sha256(password.encode()).digest()
        detected = secrets.compare_digest(digest, self.verifiers.get(name, bytes(32)))
        return record if self.enabled and detected and record and record.valid else None
