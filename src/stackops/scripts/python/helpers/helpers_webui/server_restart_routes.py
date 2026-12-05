import asyncio
from typing import cast

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.server_restart_control import RestartControl, begin_restart, cancel_restart, describe_restart


# What the restart notice of the app view reads and does (is this server older than the code on disk, restart it in place). Its routes sit under /api/server/restart.
# Reading is what pages do on a timer, so it changes nothing and costs one look at the package's files. Starting a restart names what happens to
# running tasks, always: `now` stops them and `after_tasks` waits for them, so no task ends without the person having picked that.
def server_restart_routes() -> list[Route]:
    def status(request: Request) -> JSONResponse:
        return JSONResponse(describe_restart(cast(RestartControl, request.app.state.server_restart)))

    async def restart(request: Request) -> Response:
        control = cast(RestartControl, request.app.state.server_restart)
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the restart request as application/json."}, status_code=415)
        body: object = await request.json()
        when: object = body.get("when") if isinstance(body, dict) else None
        if when != "now" and when != "after_tasks":
            return JSONResponse({"error": """Say what happens to running tasks: "when" is "now" (stop them) or "after_tasks" (wait for them)."""}, status_code=400)
        launch = control.start.launch
        if launch is None:
            return JSONResponse({"error": "This server was not started by `stackops webui`, so nothing is there to start it again. Stop it and start it again where it was started."}, status_code=409)
        begin_restart(control=control, launch=launch, when=when)
        return JSONResponse(await asyncio.to_thread(describe_restart, control), status_code=202)

    async def cancel(request: Request) -> Response:
        cancel_restart(cast(RestartControl, request.app.state.server_restart))
        return Response(status_code=204)

    return [Route("/api/server/restart", status), Route("/api/server/restart", restart, methods=["POST"]), Route("/api/server/restart", cancel, methods=["DELETE"])]
