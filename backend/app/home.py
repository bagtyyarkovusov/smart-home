from fastapi import FastAPI, HTTPException, Request

from app.auth import account
from app.climate import ClimateChange
from app.device_config import DEVICE_ROOM, DEVICES
from app.guests import guest_snapshot
from app.insights import LogProvider, LogQuery, Operation
from app.persistence import SqliteStore
from app.presets import Favorite, Schedule
from app.scenes import RestoreRequest, RunRequest, Scene


def add_home_routes(
    application: FastAPI,
    store: SqliteStore,
    device_snapshot,
    scenes,
    climate,
    provider: LogProvider,
):
    @application.post("/api/ai/logs/{operation}")
    def log_insight(operation: Operation, query: LogQuery):
        if operation == "ask" and not query.question:
            raise HTTPException(422, "Enter a question")
        entries = [
            {k: v for k, v in entry.items() if k != "requestId"}
            for entry in store.activity()
        ]
        return {
            "provider": provider.name,
            "answer": provider.answer(operation, query, entries),
        }

    @application.get("/api/home")
    async def home(request: Request):
        user = account(request)
        if grant := user.get("grant"):
            layout = {}
            for key in sorted(grant.devices):
                layout.setdefault(DEVICE_ROOM[key], []).append(key)
            return {
                "layout": [
                    {"room": room, "deviceIds": ids} for room, ids in layout.items()
                ],
                "devices": {
                    key: dict(
                        room=DEVICE_ROOM[key], **guest_snapshot(device_snapshot(key))
                    )
                    for key in sorted(grant.devices)
                },
                "scenes": [
                    scene
                    for scene in scenes.scenes.values()
                    if grant.allows_scene(scene)
                ],
                "runs": [
                    run for run in scenes.runs if run.get("owner") == grant.username
                ],
                "climate": {
                    room: {
                        key: climate.rooms[room][key]
                        for key in ("temperature", "humidity", "offline")
                    }
                    for room in sorted(grant.rooms & climate.rooms.keys())
                },
                "activity": [],
            }
        return {
            "devices": {
                key: dict(room=DEVICE_ROOM[key], **device_snapshot(key))
                for key in DEVICES
            },
            **scenes.snapshot(user["username"]),
            "climate": climate.rooms,
            "activity": store.activity() if user["role"] == "admin" else [],
        }

    @application.get("/api/devices/{device_id}/history")
    def device_history(device_id: str, request: Request):
        if device_id not in DEVICES:
            raise HTTPException(404, "Unknown device")
        user = account(request)
        if grant := user.get("grant"):
            return [
                entry
                for entry in store.activity(device_id)
                if entry.get("actor") == grant.username
            ]
        return store.activity(device_id)

    def require_admin(request):
        if account(request)["role"] != "admin":
            raise HTTPException(403, "Administrator required")

    def visible_scene(request, scene_id):
        user = account(request)
        scene = scenes.find(user["username"], scene_id)
        if not scene:
            raise HTTPException(404, "Unknown scene")
        if scene.simulates_sensor():
            require_admin(request)
        return scene

    @application.put("/api/scenes/{scene_id}/personal")
    async def save_personal(scene_id: str, scene: Scene, request: Request):
        if scene.id != scene_id or scene_id in scenes.scenes:
            raise HTTPException(422, "Choose a new personal scene ID")
        if scene.simulates_sensor():
            require_admin(request)
        scenes.book.save(account(request)["username"], scene)
        return scene

    @application.put("/api/scenes/{scene_id}/favorite")
    async def favorite(scene_id: str, settings: Favorite, request: Request):
        visible_scene(request, scene_id)
        scenes.book.favorite(account(request)["username"], scene_id, settings.favorite)
        return settings

    @application.put("/api/scenes/{scene_id}/schedule")
    async def schedule(scene_id: str, settings: Schedule, request: Request):
        scene = visible_scene(request, scene_id)
        if scene.simulates_sensor():
            raise HTTPException(422, "Sensor simulation cannot be scheduled")
        if not any(a.deviceId in settings.deviceIds for a in scene.actions):
            raise HTTPException(422, "No installed device for this scene")
        scenes.book.schedule(account(request)["username"], scene_id, settings)
        return settings

    @application.delete("/api/scenes/{scene_id}/schedule")
    async def unschedule(scene_id: str, request: Request):
        scenes.book.schedule(account(request)["username"], scene_id, None)
        return {"scheduled": False}

    @application.put("/api/scenes/{scene_id}")
    async def save_scene(scene_id: str, scene: Scene, request: Request):
        require_admin(request)
        if any(scene_id in scenes.book.personal(u) for u in scenes.book.accounts):
            raise HTTPException(409, "Scene ID unavailable")
        if scene.id != scene_id:
            raise HTTPException(422, "Scene ID mismatch")
        scenes.save(scene)
        return scene

    @application.post("/api/scenes/{scene_id}/run")
    async def run_scene(scene_id: str, settings: RunRequest, request: Request):
        user = account(request)
        grant = user.get("grant")
        active = None
        if grant:
            active = request.state.session_active
            if not active():
                raise HTTPException(401, "Sign in required")
            scene = scenes.scenes.get(scene_id)
            if not scene or not grant.allows_scene(scene):
                raise HTTPException(404, "Unknown scene")
            if (
                settings.deviceIds is not None
                and not set(settings.deviceIds) <= grant.devices
            ):
                raise HTTPException(403, "Guest action outside granted access")
        else:
            scene = visible_scene(request, scene_id)
        try:
            return scenes.start(
                scene, settings.deviceIds, user["username"], authorize=active
            )
        except ValueError as error:
            raise HTTPException(409, str(error)) from error

    @application.post("/api/scenes/{run_id}/restore")
    async def restore(run_id: str, settings: RestoreRequest, request: Request):
        try:
            return scenes.restore(
                account(request)["username"], run_id, settings.deviceIds
            )
        except ValueError as error:
            raise HTTPException(409, str(error)) from error

    @application.put("/api/climate/{room}")
    async def set_climate(room: str, settings: ClimateChange, request: Request):
        if room not in climate.rooms:
            raise HTTPException(404, "Unknown room")
        simulated = {"temperature", "humidity", "season", "outdoor", "offline"}
        if any(
            key in settings.model_fields_set
            and getattr(settings, key) != climate.rooms[room][key]
            for key in simulated
        ):
            require_admin(request)
        return climate.change(room, settings)

    @application.post("/api/climate/bath/shower")
    async def shower(request: Request):
        require_admin(request)
        return climate.change(
            "bath", ClimateChange(temperature=28, humidity=88, offline=False)
        )
