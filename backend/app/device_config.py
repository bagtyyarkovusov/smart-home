from dataclasses import dataclass
from typing import Literal

from app.domain import CapabilityValue


@dataclass(frozen=True)
class Capability:
    value_type: Literal["boolean", "enum", "integer"]
    initial: CapabilityValue
    choices: tuple[str, ...] = ()
    limits: tuple[int, int] | None = None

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
            result.update(minimum=self.limits[0], maximum=self.limits[1], unit="°C")
        return result


POWER = Capability("boolean", False)
DEVICES = {
    "lamp-7": {"power": POWER},
    "ac-1": {
        "power": POWER,
        "mode": Capability("enum", "cool", ("cool", "dry", "fan")),
        "targetTemperature": Capability("integer", 24, limits=(16, 30)),
    },
}
BOUND_TEMPLATES = {"lamp-7": "floor-lamp", "ac-1": "wall-ac"}
