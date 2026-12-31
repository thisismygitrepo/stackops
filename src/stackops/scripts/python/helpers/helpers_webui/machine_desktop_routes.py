import platform
import shutil
import subprocess
import time
from typing import cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route, WebSocketRoute
from starlette.websockets import WebSocket

from stackops.scripts.python.helpers.helpers_webui.machine_desktop_constants import (
    MACOS_SCREEN_RECORDING_URL,
    MACOS_SETTINGS_OPEN_TIMEOUT_SECONDS,
    MACOS_SHARING_SETTINGS_URL,
    VNC_PORT_MIN,
    X11VNC_POLL_SECONDS,
    X11VNC_START_WAIT_SECONDS,
)
from stackops.scripts.python.helpers.helpers_webui.machine_desktop_detect import (
    detect_desktop_status,
    discover_linux_x11_displays,
)
from stackops.scripts.python.helpers.helpers_webui.machine_desktop_ports import is_vnc_port_listening
from stackops.scripts.python.helpers.helpers_webui.machine_desktop_models import DesktopProblem
from stackops.scripts.python.helpers.helpers_webui.machine_desktop_peek import capture_desktop_jpeg, relay_desktop_peek
from stackops.scripts.python.helpers.helpers_webui.machine_desktop_vnc import parse_vnc_port, relay_vnc_socket
from stackops.scripts.python.helpers.helpers_webui.novnc_assets import describe_novnc_source, resolve_novnc_root


def _run_setup_action(action: str) -> dict[str, object] | DesktopProblem:
    if action in ("open_macos_sharing", "open_macos_screen_recording"):
        if platform.system() != "Darwin":
            return DesktopProblem(status=400, message="System Settings panes can only be opened on macOS.")
        target = MACOS_SHARING_SETTINGS_URL if action == "open_macos_sharing" else MACOS_SCREEN_RECORDING_URL
        try:
            subprocess.run(["/usr/bin/open", target], check=True, capture_output=True, timeout=MACOS_SETTINGS_OPEN_TIMEOUT_SECONDS)
        except (subprocess.SubprocessError, OSError) as error:
            return DesktopProblem(status=502, message=f"""System Settings did not open: {error}""")
        return {"ok": True, "message": "System Settings is open on this Mac."}

    if action == "start_x11vnc":
        if platform.system() != "Linux":
            return DesktopProblem(status=400, message="x11vnc can only be started on Linux.")
        binary = shutil.which("x11vnc")
        if binary is None:
            return DesktopProblem(status=404, message="x11vnc is not installed on this machine.")
        displays = discover_linux_x11_displays()
        if not displays:
            return DesktopProblem(status=404, message="No X11 display is running.")
        port = VNC_PORT_MIN
        if not is_vnc_port_listening(port=port):
            subprocess.Popen(
                [binary, "-display", displays[0], "-localhost", "-rfbport", str(port), "-shared", "-forever", "-unixpw", "-bg"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )
            deadline = time.monotonic() + X11VNC_START_WAIT_SECONDS
            while time.monotonic() < deadline:
                if is_vnc_port_listening(port=port):
                    break
                time.sleep(X11VNC_POLL_SECONDS)
        if not is_vnc_port_listening(port=port):
            return DesktopProblem(status=502, message="x11vnc was started and did not begin sharing the desktop in time. Try again.")
        return {"ok": True, "port": port, "message": "Desktop sharing has started."}

    return DesktopProblem(status=400, message=f"""Unsupported desktop setup action: {action}""")


def machine_desktop_routes() -> list[BaseRoute]:
    async def status(_request: Request) -> JSONResponse:
        return JSONResponse(await run_in_threadpool(detect_desktop_status))

    def novnc_status(_request: Request) -> JSONResponse:
        source = describe_novnc_source()
        return JSONResponse({"source": source, "ready": source != "download"})

    async def prepare_novnc(_request: Request) -> JSONResponse:
        try:
            await run_in_threadpool(resolve_novnc_root)
        except Exception as error:
            return JSONResponse({"error": f"""Could not prepare noVNC: {error}"""}, status_code=502)
        source = describe_novnc_source()
        return JSONResponse({"source": source, "ready": True})

    async def snapshot(_request: Request) -> Response:
        result = await run_in_threadpool(capture_desktop_jpeg)
        match result:
            case DesktopProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case bytes():
                return Response(content=result, media_type="image/jpeg")

    async def setup(request: Request) -> JSONResponse:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the setup request as application/json."}, status_code=415)
        try:
            body_raw: object = await request.json()
        except ValueError:
            return JSONResponse({"error": "The setup request is not valid JSON."}, status_code=400)
        if not isinstance(body_raw, dict):
            return JSONResponse({"error": "The setup request must be a JSON object."}, status_code=400)
        body = cast(dict[str, object], body_raw)
        action = body.get("action")
        if not isinstance(action, str) or action == "":
            return JSONResponse({"error": "Provide an action name."}, status_code=400)
        result = await run_in_threadpool(_run_setup_action, action)
        match result:
            case DesktopProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case dict():
                return JSONResponse(result)

    async def vnc_socket(websocket: WebSocket) -> None:
        port = parse_vnc_port(raw=websocket.query_params.get("port", ""))
        if port is None:
            await websocket.close(code=1008)
            return
        await relay_vnc_socket(websocket=websocket, port=port)

    async def peek_socket(websocket: WebSocket) -> None:
        await relay_desktop_peek(websocket=websocket)

    return [
        Route("/api/machine/desktop/status", status, methods=["GET"]),
        Route("/api/machine/desktop/novnc", novnc_status, methods=["GET"]),
        Route("/api/machine/desktop/novnc/prepare", prepare_novnc, methods=["POST"]),
        Route("/api/machine/desktop/snapshot", snapshot, methods=["GET"]),
        Route("/api/machine/desktop/setup", setup, methods=["POST"]),
        WebSocketRoute("/ws/machine/desktop/vnc", vnc_socket),
        WebSocketRoute("/ws/machine/desktop/peek", peek_socket),
    ]
