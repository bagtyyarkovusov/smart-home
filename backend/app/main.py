import os
import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path

from anyio import CancelScope, create_task_group
from fastapi import FastAPI, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.convertors import PathConvertor, register_url_convertor
from starlette.websockets import WebSocket, WebSocketDisconnect

from app.activity import event
from app.auth import ORIGIN, account, account_enabled, install_sessions
from app.climate import ClimateStrategy
from app.control import (
    CommandService,
    InvalidCommandPlanError,
    UnknownDeviceError,
    UnsupportedCapabilityError,
)
from app.device import SimulatedDevice
from app.device_config import DEVICE_ROOM, DEVICES
from app.domain import CommandIntent
from app.energy import add_energy_routes
from app.home import add_home_routes
from app.insights import LocalLogs, LogProvider
from app.models import LayoutDocument, ManualCommandRequest, PascalLayoutDocument
from app.persistence import LayoutConflict, SqliteStore, layout_tag
from app.realtime import EventHub
from app.scenes import SceneStrategy
from app.strategy import ManualCommandStrategy

LAYOUT_ID = "week-13"
PASCAL_LAYOUT_KEY = "week-13/pascal"


class RequestIdConvertor(PathConvertor):
    # ASGI decodes escaped slashes and newlines before route matching.
    regex = r"(?s:.+)"


register_url_convertor("request_id", RequestIdConvertor())


def create_app(
    database_path: Path | str | None = None,
    layout_store: SqliteStore | None = None,
    simulator_mode: str | None = None,
    command_timeout_seconds: float | None = None,
    log_provider: LogProvider | None = None,
) -> FastAPI:
    resolved_database_path = Path(
        database_path
        or os.environ.get(
            "SMART_HOME_DB_PATH",
            Path(__file__).parent.parent / "data" / "smart-home.sqlite3",
        )
    )
    store = layout_store or SqliteStore(resolved_database_path)
    store.initialize()
    events = EventHub()
    resolved_timeout = command_timeout_seconds
    if resolved_timeout is None:
        resolved_timeout = float(
            os.environ.get("SMART_HOME_COMMAND_TIMEOUT_SECONDS", "1.0")
        )
    device = SimulatedDevice(
        mode=simulator_mode or os.environ.get("SMART_HOME_SIMULATOR_MODE", "success"),
        delay_seconds=float(os.environ.get("SMART_HOME_SIMULATOR_DELAY_SECONDS", "0")),
    )
    commands = CommandService(
        store=store,
        device=device,
        events=events,
        timeout_seconds=resolved_timeout,
    )
    strategy = ManualCommandStrategy(commands)
    climate = ClimateStrategy(store, strategy)
    scenes = SceneStrategy(store, strategy, climate)

    @asynccontextmanager
    async def lifespan(_application: FastAPI):
        try:
            await commands.recover_pending()
            scenes.recover()
            climate.start()
            async with create_task_group() as tasks:
                tasks.start_soon(advance_travelling_vehicle)
                try:
                    yield
                finally:
                    tasks.cancel_scope.cancel()
        finally:
            await climate.stop()
            await scenes.stop()
            await commands.shutdown()

    application = FastAPI(title="Smart Home API", lifespan=lifespan)

    valid_session = install_sessions(
        application,
        store,
        fixture=database_path is not None or layout_store is not None,
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=[ORIGIN],
        allow_credentials=True,
        expose_headers=["ETag"],
        allow_methods=["GET", "PUT", "POST", "DELETE"],
        allow_headers=["Content-Type", "If-Match", "If-None-Match"],
    )

    @application.exception_handler(RequestValidationError)
    async def validation_error_handler(request, _error):
        if request.url.path.startswith(
            (
                "/api/climate/",
                "/api/scenes/",
                "/api/ai/",
                "/api/users",
                "/api/session",
                "/api/energy",
            )
        ):
            return JSONResponse(
                status_code=422,
                content={"detail": "Invalid policy or unsupported setting"},
            )
        is_command = "/devices/" in request.url.path
        device_id = request.path_params.get("device_id")
        return JSONResponse(
            status_code=422,
            content={
                "error": {
                    "code": "invalid_command" if is_command else "invalid_layout",
                    "message": (
                        (
                            "Expected a valid power command."
                            if device_id == "lamp-7" or device_id not in DEVICES
                            else "Expected a valid device command."
                        )
                        if is_command
                        else "Expected a valid Week 13 layout."
                    ),
                }
            },
        )

    def load_layout(key: str) -> dict[str, object] | JSONResponse:
        layout = store.get(key)
        if layout is None:
            return JSONResponse(
                status_code=404,
                content={
                    "error": {
                        "code": "layout_not_found",
                        "message": "No layout has been saved.",
                    }
                },
            )
        # The stricter PUT schema still lets users retrieve previously saved data.
        return layout

    def save_layout(key: str, document: dict[str, object]) -> JSONResponse | None:
        try:
            store.save(key, document)
        except sqlite3.Error:
            return JSONResponse(
                status_code=500,
                content={
                    "error": {
                        "code": "layout_save_failed",
                        "message": "Could not save the layout. Try again.",
                    }
                },
            )
        return None

    @application.get(f"/api/layouts/{LAYOUT_ID}", response_model=None)
    def get_layout() -> dict[str, object] | JSONResponse:
        return load_layout(LAYOUT_ID)

    @application.put(f"/api/layouts/{LAYOUT_ID}", response_model=LayoutDocument)
    def put_layout(document: LayoutDocument) -> LayoutDocument | JSONResponse:
        return save_layout(LAYOUT_ID, document.model_dump(mode="json")) or document

    @application.get(f"/api/layouts/{PASCAL_LAYOUT_KEY}", response_model=None)
    def get_pascal_layout(response: Response) -> dict[str, object] | JSONResponse:
        doc = load_layout(PASCAL_LAYOUT_KEY)
        if isinstance(doc, dict):
            response.headers["ETag"] = layout_tag(doc)
        return doc

    @application.put(f"/api/layouts/{PASCAL_LAYOUT_KEY}", response_model=None)
    def put_pascal_layout(
        layout: PascalLayoutDocument,
        request: Request,
        response: Response,
    ) -> dict[str, object] | JSONResponse:
        document = layout.model_dump(mode="json", exclude_unset=True)
        expected = request.headers.get("if-match")
        create = request.headers.get("if-none-match") == "*"
        response.headers["ETag"] = layout_tag(document)
        if expected is None and not create:
            # Legacy fixture import clients explicitly replace the document.
            return save_layout(PASCAL_LAYOUT_KEY, document) or document
        try:
            store.save(PASCAL_LAYOUT_KEY, document, expected=expected, create=create)
        except LayoutConflict:
            return JSONResponse(
                {"detail": "Layout changed. Reload before editing."}, 412
            )
        except sqlite3.Error:
            return JSONResponse({"detail": "Layout save failed."}, 500)
        return document

    def device_snapshot(device_id: str) -> dict[str, object]:
        return {
            "capabilities": {
                key: capability.as_dict()
                for key, capability in DEVICES[device_id].items()
            },
            "states": [state.as_dict() for state in store.get_device_states(device_id)],
        }

    @application.get("/api/devices/{device_id}/state", response_model=None)
    def get_device_state(
        device_id: str, all_capabilities: bool = Query(False, alias="all")
    ) -> dict[str, object] | JSONResponse:
        if (device_id != "lamp-7" or all_capabilities) and device_id in DEVICES:
            return device_snapshot(device_id)
        state = store.get_device_state(device_id)
        if state is None:
            return JSONResponse(
                status_code=404,
                content={
                    "error": {
                        "code": "device_not_found",
                        "message": "The requested device does not exist.",
                    }
                },
            )
        return state.as_dict()

    @application.post("/api/devices/{device_id}/commands", response_model=None)
    async def post_command(
        device_id: str,
        command_request: ManualCommandRequest,
        request: Request,
    ) -> dict[str, object] | JSONResponse:
        if (
            command_request.capability == "occupied"
            and account(request)["role"] != "admin"
        ):
            return JSONResponse({"detail": "Administrator required"}, 403)
        intent = CommandIntent(
            request_id=command_request.requestId,
            capability=command_request.capability,
            value=command_request.value,
        )
        try:
            if device_id not in DEVICES and (
                intent.capability != "power" or type(intent.value) is not bool
            ):
                raise InvalidCommandPlanError("Expected a valid power command.")
            acceptance = strategy.submit(device_id, intent)
        except UnknownDeviceError:
            return JSONResponse(
                status_code=404,
                content={
                    "error": {
                        "code": "device_not_found",
                        "message": "The requested device does not exist.",
                    }
                },
            )
        except InvalidCommandPlanError as error:
            if device_id in DEVICES:
                store.record(
                    event(
                        "command",
                        "rejected",
                        DEVICE_ROOM[device_id],
                        "设备参数无效",
                        "Unsupported setting",
                        deviceId=device_id,
                        requestId=intent.request_id,
                        capability=intent.capability[:64],
                    )
                )
            unsupported = device_id != "lamp-7" and isinstance(
                error, UnsupportedCapabilityError
            )
            return JSONResponse(
                status_code=422,
                content={
                    "error": {
                        "code": "unsupported_capability"
                        if unsupported
                        else "invalid_command",
                        "message": (
                            "Expected a valid power command."
                            if device_id == "lamp-7" and intent.capability == "power"
                            else str(error)
                        ),
                    }
                },
            )
        except ValueError:
            return JSONResponse(
                status_code=409,
                content={
                    "error": {
                        "code": "request_id_conflict",
                        "message": "The request ID is already used by another command.",
                    }
                },
            )
        if acceptance.created:
            scenes.take_over(device_id)
            climate.hold(device_id)
        command = acceptance.command.as_dict()
        return JSONResponse(
            status_code=202 if acceptance.created else 200,
            content=command,
        )

    @application.get("/api/devices/{device_id}/commands/{request_id:request_id}")
    def get_command(device_id: str, request_id: str) -> JSONResponse:
        command = store.get_command(request_id)
        if command is None or command.device_id != device_id:
            return JSONResponse(
                status_code=404,
                content={
                    "error": {
                        "code": "command_not_found",
                        "message": "The requested command does not exist.",
                    }
                },
            )
        return JSONResponse(status_code=200, content=command.as_dict())

    @application.websocket("/api/ws")
    async def websocket_endpoint(websocket: WebSocket) -> None:
        if (
            not valid_session(websocket)
            or websocket.headers.get("origin", ORIGIN) != ORIGIN
        ):
            await websocket.close(code=1008)
            return
        await websocket.accept()
        queue = await events.subscribe()
        all_devices = websocket.query_params.get("devices") == "all"

        async def send_events(cancel_scope: CancelScope) -> None:
            while True:
                event = await queue.get()
                if not valid_session(websocket):
                    await websocket.close(code=1008)
                    cancel_scope.cancel()
                    return
                if not all_devices and (
                    event.get("command", {}).get("deviceId") != "lamp-7"
                    or event.get("command", {}).get("capability") != "power"
                ):
                    continue
                try:
                    await websocket.send_json(event)
                except WebSocketDisconnect as error:
                    if "command" in event:
                        commands.command_log(
                            "command.websocket_send_failed",
                            event["command"],
                            revision=event["revision"],
                            error=error,
                        )
                    cancel_scope.cancel()
                    return

        try:
            state = store.get_device_state("lamp-7")
            if state is None:
                await websocket.close(code=1011)
                return

            snapshot = {
                "type": "snapshot",
                "revision": store.get_stream_revision(),
                "state": state.as_dict(),
            }
            if all_devices:
                snapshot["devices"] = {
                    device_id: device_snapshot(device_id) for device_id in DEVICES
                }
            await websocket.send_json(snapshot)
            async with create_task_group() as tasks:
                tasks.start_soon(send_events, tasks.cancel_scope)
                while (await websocket.receive())["type"] != "websocket.disconnect":
                    pass
                tasks.cancel_scope.cancel()
        except WebSocketDisconnect:
            pass
        finally:
            with CancelScope(shield=True):
                await events.unsubscribe(queue)

    def run_household_scene(name, owner, run_id=None):
        if not account_enabled(store, owner):
            raise ValueError("Account unavailable")
        scene = scenes.scenes[name]
        if owner != "admin" and scene.simulates_sensor():
            raise ValueError("Sensor simulation requires an administrator")
        return scenes.start(scene, None, owner, run_id=run_id)

    advance_travelling_vehicle = add_energy_routes(
        application,
        store,
        device_snapshot,
        on_scene=run_household_scene,
    )
    add_home_routes(
        application,
        store,
        device_snapshot,
        scenes,
        climate,
        log_provider or LocalLogs(),
    )
    return application


app = create_app()
