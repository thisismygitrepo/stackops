import asyncio
import signal
import threading
import time
from dataclasses import dataclass
from typing import cast

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route, WebSocketRoute
from starlette.websockets import WebSocket, WebSocketDisconnect

from stackops.scripts.python.helpers.helpers_webui.other_machines_constants import KEPT_STOP_MARK, MACHINE_IDLE_CHECK_SECONDS
from stackops.scripts.python.helpers.helpers_webui.other_machines_marker import OpenedFrom, check_opened_from, decode_marker
from stackops.scripts.python.helpers.helpers_webui.runs import Run


@dataclass
class Stay:
    last_use: float
    stopping: bool


# What a web UI opened from another machine does about its own life, now that it does not end with the SSH connection that started it. It
# stops when its page asks it to, and by itself once no page of it has been open and no task of it has been running for the time the opening
# machine set. Either way it says why on its last line, which the command holding the connection passes on (`other_machines_kept.py`).
def kept_server_routes(opened_from: OpenedFrom | None, runs: dict[str, Run]) -> list[BaseRoute]:
    if opened_from is None:
        return []
    stay = Stay(last_use=time.time(), stopping=False)

    # Ends the server the way Ctrl+C does, so its tasks are stopped and its port is given back.
    def stop(reason: str) -> None:
        if stay.stopping:
            return
        stay.stopping = True
        print(f"""{KEPT_STOP_MARK}{reason}""", flush=True)
        signal.raise_signal(signal.SIGINT)

    # A thread and not a task of the server's loop: it has to run from the moment the server exists, also when no request ever reaches it.
    # A task counts as in use while it runs and at the moment it ended, so one that ran between two looks is not missed.
    def watch_idle() -> None:
        while not stay.stopping:
            time.sleep(MACHINE_IDLE_CHECK_SECONDS)
            now = time.time()
            stay.last_use = max([stay.last_use, *(now if run.outcome is None else run.outcome.finished_at for run in list(runs.values()))])
            idle_seconds = opened_from["idle_stop_seconds"]
            if now - stay.last_use >= idle_seconds:
                count, unit = (idle_seconds / 3600, "hour") if idle_seconds >= 3600 else (idle_seconds / 60, "minute")
                stop(f"""no page of it was open and none of its tasks was running for {count:g} {unit}{"" if count == 1 else "s"}.""")

    threading.Thread(target=watch_idle, name="stackops-webui-idle", daemon=True).start()

    # Asked by the page's capsule and by the command that holds the connection. An answer from here means the connection works.
    async def link_state(_request: Request) -> JSONResponse:
        return JSONResponse({"role": "there", "state": "connected"})

    # The machine that connects is the one the pages lead back to. `opened_from` is the very object the page's start data holds, so changing
    # it here is what the next page load reads.
    async def set_opener(request: Request) -> Response:
        body: object = await request.json()
        marker = cast(dict[str, object], body).get("marker") if isinstance(body, dict) else None
        if not isinstance(marker, str):
            return JSONResponse({"error": "`marker` must be the text the opening machine sent."}, status_code=400)
        try:
            opened_from.update(check_opened_from(decode_marker(marker)))
        except ValueError as error:
            return JSONResponse({"error": str(error)}, status_code=400)
        return Response(status_code=204)

    async def stop_here(_request: Request) -> Response:
        # A moment later, so this answer is on its way before the server closes its connections.
        asyncio.get_running_loop().call_later(0.3, stop, "it was stopped with the Stop button.")
        return Response(status_code=204)

    # Every open page keeps one of these and says so now and then (other_machines_away.js). The time of the last word is what counts, not the
    # connection: one to a laptop that went to sleep can look open for hours.
    async def presence(websocket: WebSocket) -> None:
        await websocket.accept()
        try:
            while True:
                stay.last_use = time.time()
                await websocket.receive_text()
        except WebSocketDisconnect:
            pass

    return [
        Route("/api/other-machines/link", link_state, methods=["GET"]),
        Route("/api/other-machines/opener", set_opener, methods=["POST"]),
        Route("/api/other-machines/stop-here", stop_here, methods=["POST"]),
        WebSocketRoute("/ws/other-machines/presence", presence),
    ]
