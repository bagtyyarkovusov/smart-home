"""Energy and garage routes for the local household."""

import time
from copy import deepcopy
from threading import Lock

from anyio import sleep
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

    def update(change=None, actor=None, *, travelling_only=False):
        with lock:
            state = store.policy("energy", None)
            if travelling_only and (not state or not state.get("trip")):
                return None
            watts = device_watts(device_snapshot)
            now = clock()
            state = state or initial(now, watts)
            state.setdefault("season", "summer")
            home_actor = advance(state, now)
            state["watts"] = watts
            away_actor = None
            rejection = None
            entry = None
            if change:
                patch = change.model_dump(exclude_unset=True)
                try:
                    candidate = deepcopy(state)
                    apply(candidate, patch.copy(), actor)
                    state = candidate
                    if patch.get("mode") == "away":
                        away_actor = actor
                except ValueError as error:
                    rejection = str(error)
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
            store.persist("energy", state, None if rejection else entry)
            return view(state), home_actor, away_actor, rejection

    def complete(result):
        data, home_actor, away_actor, rejection = result
        for scene, owner in (("Home", home_actor), ("Away", away_actor)):
            if owner is None:
                continue
            try:
                data["arrival"] = on_scene(scene, owner)["status"]
            except (ValueError, KeyError, HTTPException):
                data["arrival"] = "failed"
        if rejection:
            raise HTTPException(409, rejection)
        return data

    async def advance_travelling_vehicle():
        while True:
            await sleep(0.5)
            result = await run_in_threadpool(update, travelling_only=True)
            if result:
                complete(result)

    @application.get("/api/energy")
    async def read_energy():
        return complete(await run_in_threadpool(update))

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
        return complete(await run_in_threadpool(update, change, user["username"]))

    return advance_travelling_vehicle
