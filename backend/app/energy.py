"""Energy and garage routes for the local household."""

import logging
import sqlite3
import time
from copy import deepcopy
from threading import Lock
from uuid import uuid4

from anyio import sleep
from fastapi import FastAPI, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from app import auth
from app.activity import event
from app.energy_insights import forecast, record_anomalies, sample_day
from app.energy_model import (
    RESIDENT,
    Change,
    accumulate,
    advance,
    apply,
    device_watts,
    initial,
    power,
    view,
)
from app.scenes import SceneBusy


def add_energy_routes(
    application: FastAPI, store, device_snapshot, on_scene, *, clock=time.time
):
    lock = Lock()

    def update(change=None, actor=None, *, travelling_only=False):
        with lock:
            state = store.policy("energy", None)
            if travelling_only and (
                not state or not (state.get("trip") or state.get("pendingHome"))
            ):
                return None
            watts = device_watts(device_snapshot)
            now = clock()
            state = state or initial(now, watts)
            state.setdefault("season", "summer")
            home_actor = advance(state, now)
            pending = state.setdefault("pendingHome", [])
            if home_actor:
                pending.append({"id": uuid4().hex, "actor": home_actor})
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
            reading = view(state)
            record_anomalies(state, reading, now)
            reading["anomalies"] = state["anomalies"]
            store.persist("energy", state, None if rejection else entry)
            return reading, next(iter(pending), None), away_actor, rejection

    def acknowledge_home(run_id):
        with lock:
            state = store.policy("energy", None)
            state["pendingHome"] = [
                entry for entry in state["pendingHome"] if entry["id"] != run_id
            ]
            store.persist("energy", state)

    async def complete(result):
        data, pending_home, away_actor, rejection = result
        if pending_home:
            try:
                data["arrival"] = on_scene(
                    "Home", pending_home["actor"], pending_home["id"]
                )["status"]
            except SceneBusy:
                pass  # The background worker retries after the current scene settles.
            except (ValueError, KeyError, HTTPException):
                data["arrival"] = "failed"
            if "arrival" in data:
                await run_in_threadpool(acknowledge_home, pending_home["id"])
        if away_actor:
            try:
                data["arrival"] = on_scene("Away", away_actor)["status"]
            except (ValueError, KeyError, HTTPException):
                data["arrival"] = "failed"
        if rejection:
            raise HTTPException(409, rejection)
        return data

    async def advance_travelling_vehicle():
        while True:
            await sleep(0.5)
            try:
                result = await run_in_threadpool(update, travelling_only=True)
                if result:
                    await complete(result)
            except sqlite3.Error:
                logging.exception("Garage update interrupted; retrying")

    @application.get("/api/energy")
    async def read_energy():
        return await complete(await run_in_threadpool(update))

    @application.get("/api/energy/forecast")
    def read_forecast():
        with lock:
            now = clock()
            watts = device_watts(device_snapshot)
            state = store.policy("energy", initial(now, watts))
            state.setdefault("season", "summer")
            advance(state, now)
            state["watts"] = watts
            return {
                "weather": state["weather"],
                "hours": forecast(state, advance, power),
            }

    @application.get("/api/energy/demo")
    def read_demo():
        return {"frames": sample_day(initial, accumulate, power)}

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
        return await complete(await run_in_threadpool(update, change, user["username"]))

    return advance_travelling_vehicle
