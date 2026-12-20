import asyncio
from pathlib import Path
from typing import cast

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route, WebSocketRoute
from starlette.websockets import WebSocket, WebSocketDisconnect

from stackops.scripts.python.helpers.helpers_webui.constants import MAX_TERMINAL_CELLS, MIN_TERMINAL_CELLS
from stackops.scripts.python.helpers.helpers_webui.machine_shell_constants import SHELL_DEFAULT_COLUMNS, SHELL_DEFAULT_ROWS
from stackops.scripts.python.helpers.helpers_webui.machine_shell_registry import (
    ShellEvent,
    ShellProblem,
    ShellRegistry,
    ShellSession,
    describe_shell,
    resolve_login_shell,
    start_shell,
    stop_shell,
    subscribe_shell,
)


def _clamp_dimension(raw: object, fallback: int) -> int:
    if isinstance(raw, int) and not isinstance(raw, bool):
        return max(MIN_TERMINAL_CELLS, min(MAX_TERMINAL_CELLS, raw))
    return fallback


async def _relay_shell(websocket: WebSocket, session: ShellSession) -> None:
    await websocket.accept()
    snapshot, queue = subscribe_shell(session=session)
    if snapshot != b"":
        await websocket.send_bytes(snapshot)
    if session.outcome is not None:
        await websocket.send_json(describe_shell(session=session))

    async def forward_events() -> None:
        while True:
            event: ShellEvent = await queue.get()
            if isinstance(event, bytes):
                await websocket.send_bytes(event)
            else:
                await websocket.send_json(describe_shell(session=session))

    forwarder = asyncio.create_task(forward_events())
    try:
        while True:
            message: dict[str, object] = await websocket.receive_json()
            if session.outcome is not None:
                continue
            match message:
                case {"type": "input", "data": str() as data}:
                    session.handle.write(data.encode())
                case {"type": "resize", "rows": int() as rows, "columns": int() as columns}:
                    clamped_rows = max(MIN_TERMINAL_CELLS, min(MAX_TERMINAL_CELLS, rows))
                    clamped_columns = max(MIN_TERMINAL_CELLS, min(MAX_TERMINAL_CELLS, columns))
                    session.handle.resize(clamped_rows, clamped_columns)
                case _:
                    raise ValueError(f"""Unexpected shell message: {message}""")
    except (WebSocketDisconnect, ValueError):
        pass
    finally:
        forwarder.cancel()
        await asyncio.gather(forwarder, return_exceptions=True)
        session.subscribers.discard(queue)


def machine_shell_routes(registry: ShellRegistry, working_directory: str) -> list[BaseRoute]:
    def list_shells(_request: Request) -> JSONResponse:
        program, _argv = resolve_login_shell()
        return JSONResponse(
            {
                "default_shell": program,
                "default_label": Path(program).name,
                "working_directory": working_directory,
                "shells": [describe_shell(session=session) for session in registry.sessions.values()],
            }
        )

    async def create_shell(request: Request) -> JSONResponse:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the shell request as application/json."}, status_code=415)
        try:
            body_raw: object = await request.json()
        except ValueError:
            return JSONResponse({"error": "The shell request is not valid JSON."}, status_code=400)
        if not isinstance(body_raw, dict):
            return JSONResponse({"error": "The shell request must be a JSON object."}, status_code=400)
        body = cast(dict[str, object], body_raw)
        requested_dir = body.get("working_directory")
        target_dir = requested_dir if isinstance(requested_dir, str) and requested_dir.strip() != "" else working_directory
        rows = _clamp_dimension(raw=body.get("rows"), fallback=SHELL_DEFAULT_ROWS)
        columns = _clamp_dimension(raw=body.get("columns"), fallback=SHELL_DEFAULT_COLUMNS)
        result = start_shell(registry=registry, working_directory=target_dir, rows=rows, columns=columns)
        match result:
            case ShellProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case ShellSession():
                return JSONResponse(describe_shell(session=result), status_code=201)

    async def delete_shell(request: Request) -> Response:
        session = registry.sessions.pop(request.path_params["shell_id"], None)
        if session is not None:
            stop_shell(session=session)
        return Response(status_code=204)

    async def shell_socket(websocket: WebSocket) -> None:
        session = registry.sessions.get(websocket.path_params["shell_id"])
        if session is None:
            await websocket.close(code=4404)
            return
        await _relay_shell(websocket=websocket, session=session)

    return [
        Route("/api/machine/shells", list_shells, methods=["GET"]),
        Route("/api/machine/shells", create_shell, methods=["POST"]),
        Route("/api/machine/shells/{shell_id}", delete_shell, methods=["DELETE"]),
        WebSocketRoute("/ws/machine/shells/{shell_id}", shell_socket),
    ]
