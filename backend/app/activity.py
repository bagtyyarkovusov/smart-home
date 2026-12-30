"""Resident-visible audit trail; never include raw payloads or exception text."""

from contextvars import ContextVar
from datetime import UTC, datetime

from app.device_config import DEVICE_ROOM
from app.domain import CommandRecord

actor = ContextVar("actor", default="system")


def timestamp() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def event(kind: str, status: str, room: str, zh: str, en: str, **details) -> dict:
    return {
        "time": timestamp(),
        "type": kind,
        "actor": actor.get(),
        "room": room,
        "deviceId": "",
        "status": status,
        "message": zh,
        "english": en,
        **details,
    }


def command_event(command: CommandRecord, previous, confirmed_at=None) -> dict:
    state = command.status.value
    zh, en = {
        "succeeded": ("设备已确认", "Device confirmed"),
        "timed_out": ("命令超时", "Command timed out"),
        "rejected": ("命令被拒绝", "Command rejected"),
    }[state]
    return event(
        "command",
        state,
        DEVICE_ROOM.get(command.device_id, ""),
        zh,
        en,
        time=confirmed_at or timestamp(),
        previous=previous,
        deviceId=command.device_id,
        requestId=command.request_id,
        capability=command.capability,
        value=command.value,
    )
