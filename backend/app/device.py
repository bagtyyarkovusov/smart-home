import asyncio

from app.device_config import DEVICES
from app.domain import CapabilityValue, CommandPlan


class SimulatedDevice:
    def __init__(self, mode: str = "success", delay_seconds: float = 0.0) -> None:
        if mode not in {"success", "timeout"}:
            raise ValueError("simulator mode must be 'success' or 'timeout'")
        self.mode = mode
        self.delay_seconds = delay_seconds

    async def apply(self, plan: CommandPlan) -> CapabilityValue:
        capability = DEVICES.get(plan.device_id, {}).get(plan.capability)
        if capability is None or not capability.accepts(plan.value):
            raise ValueError("The simulator does not support this action.")
        if self.mode == "timeout":
            await asyncio.Event().wait()
        if self.delay_seconds:
            await asyncio.sleep(self.delay_seconds)
        return plan.value
