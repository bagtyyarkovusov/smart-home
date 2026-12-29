"""Energy and garage routes for the local household."""

import time
from threading import Lock

from fastapi import FastAPI, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from app import auth
from app.activity import event
from app.energy_model import (
    RESIDENT,
    Change,
    advance,
    apply,
    device_watts,
    initial,
    view,
)


def add_energy_routes(
    application: FastAPI, store, device_snapshot, on_scene, *, clock=time.time
):
    lock = Lock()

    def update(change=None, actor=None):
        with lock:
            watts = device_watts(device_snapshot)
            now = clock()
            state = store.policy("energy", initial(now, watts))
            state.setdefault("season", "summer")
            advance(state, now)
            state["watts"] = watts
            trigger = None
            entry = None
            if change:
                patch = change.model_dump(exclude_unset=True)
                try:
                    if apply(state, patch.copy()):
                        trigger = "Home"
                    elif patch.get("mode") == "away":
                        trigger = "Away"
                except ValueError as error:
                    raise HTTPException(409, str(error)) from error
                garage = bool(
                    patch.keys() & ((RESIDENT - {"mode"}) | {"obstructed", "fault"})
                )
                entry = event(
                    "garage" if garage else "energy",
                    "succeeded",
                    "garage" if garage else "",
                    "车库模拟已更新" if garage else "能源模拟已更新",
                    "Garage simulation updated"
                    if garage
                    else "Energy simulation updated",
                    settings=patch,
                    actor=actor,
                )
            store.persist("energy", state, entry)
            return view(state), trigger

    @application.get("/api/energy")
    def read_energy():
        return update()[0]

    @application.post("/api/energy")
    async def change_energy(change: Change, request: Request):
        user = auth.account(request)
        if (
            not change.model_fields_set
            or None in change.model_dump(exclude_unset=True).values()
        ):
            raise HTTPException(422, "invalid_change")
        if change.model_fields_set - RESIDENT and user["role"] != "admin":
            raise HTTPException(403, "admin_only")
        data, trigger = await run_in_threadpool(update, change, user["username"])
        if trigger:
            try:
                data["arrival"] = on_scene(trigger, user["username"])["status"]
            except (ValueError, KeyError, HTTPException):
                data["arrival"] = "failed"
        return data
