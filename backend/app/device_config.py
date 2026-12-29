import json
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from app.domain import CapabilityValue


@dataclass(frozen=True)
class Capability:
    value_type: Literal["boolean", "enum", "integer"]
    initial: CapabilityValue
    choices: tuple[str, ...] = ()
    limits: tuple[int, int] | None = None
    unit: str = ""

    def accepts(self, value: CapabilityValue) -> bool:
        if type(value) is not type(self.initial):
            return False
        if self.choices:
            return value in self.choices
        if self.limits is not None:
            return type(value) is int and self.limits[0] <= value <= self.limits[1]
        return True

    def as_dict(self) -> dict[str, str | int | list[str]]:
        result: dict[str, str | int | list[str]] = {"valueType": self.value_type}
        if self.choices:
            result["choices"] = list(self.choices)
        if self.limits:
            result.update(minimum=self.limits[0], maximum=self.limits[1])
            if self.unit:
                result["unit"] = self.unit
        return result


CAPABILITIES = {
    "power": Capability("boolean", False),
    "brightness": Capability("integer", 100, limits=(1, 100), unit="%"),
    "opening": Capability("integer", 75, limits=(0, 100), unit="%"),
    "occupied": Capability("boolean", True),
    "mode": Capability("enum", "cool", ("cool", "dry", "fan")),
    "targetTemperature": Capability("integer", 24, limits=(16, 30), unit="°C"),
    "speed": Capability("integer", 2, limits=(1, 3)),
}

ROOMS = json.loads(Path(__file__).with_name("devices.json").read_text())
DEVICE_ROOM = {device: room for room, devices in ROOMS.items() for device in devices}
DEVICES = {
    device: {key: CAPABILITIES[key] for key in capabilities}
    for devices in ROOMS.values()
    for device, capabilities in devices.items()
}
BOUND_TEMPLATES = {
    "lamp-7": "floor-lamp",
    "ac-1": "wall-ac",
    "shade-living": "wall-curtain",
}
