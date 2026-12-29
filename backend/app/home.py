from fastapi import FastAPI, HTTPException

from app.climate import ClimateChange
from app.device_config import DEVICE_ROOM, DEVICES
from app.insights import LogProvider, LogQuery, Operation
from app.persistence import SqliteStore
from app.scenes import RunRequest, Scene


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
    async def home():
        return {
            "devices": {
                key: dict(room=DEVICE_ROOM[key], **device_snapshot(key))
                for key in DEVICES
            },
            "scenes": list(scenes.scenes.values()),
            "runs": scenes.runs,
            "climate": climate.rooms,
            "activity": store.activity(),
        }

    @application.get("/api/devices/{device_id}/history")
    def device_history(device_id: str):
        if device_id not in DEVICES:
            raise HTTPException(404, "Unknown device")
        return store.activity(device_id)

    @application.put("/api/scenes/{scene_id}")
    async def save_scene(scene_id: str, scene: Scene):
        if scene.id != scene_id:
            raise HTTPException(422, "Scene ID mismatch")
        scenes.save(scene)
        return scene

    @application.post("/api/scenes/{scene_id}/run")
    async def run_scene(scene_id: str, settings: RunRequest):
        if scene_id not in scenes.scenes:
            raise HTTPException(404, "Unknown scene")
        try:
            return scenes.start(scenes.scenes[scene_id], settings.deviceIds)
        except ValueError as error:
            raise HTTPException(409, str(error)) from error

    @application.put("/api/climate/{room}")
    async def set_climate(room: str, settings: ClimateChange):
        if room not in climate.rooms:
            raise HTTPException(404, "Unknown room")
        return climate.change(room, settings)

    @application.post("/api/climate/bath/shower")
    async def shower():
        return climate.change(
            "bath", ClimateChange(temperature=28, humidity=88, offline=False)
        )
