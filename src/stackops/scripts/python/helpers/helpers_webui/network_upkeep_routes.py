import platform
from collections.abc import Callable

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.network_upkeep_connectors import check_connector
from stackops.scripts.python.helpers.helpers_webui.network_upkeep_copy import preview_copy, read_settings_routes
from stackops.scripts.python.helpers.helpers_webui.network_upkeep_model import UpkeepProblem
from stackops.scripts.python.helpers.helpers_webui.network_upkeep_service import read_service_standing


# What the upkeep views of the Cloudflare tunnels page read and change beyond what their commands print. Their routes sit under /api/network/upkeep.
# Nothing here changes a machine: the views start the three commands as tasks. These routes read what the views show before that: how the
# service stands on this machine, what a machine that carries a tunnel runs, which routes a settings file publishes, and what a copy would write.
def network_upkeep_routes() -> list[Route]:
    def answer(result: object) -> Response:
        match result:
            case UpkeepProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case _:
                return JSONResponse(result)

    # What reaches another machine takes as long as that machine takes to answer, so it must not hold up the server's other answers.
    async def asked(request: Request, read: Callable[[object], object]) -> Response:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send what to read as application/json."}, status_code=415)
        return answer(await run_in_threadpool(read, await request.json()))

    def service(_request: Request) -> Response:
        return answer(read_service_standing(system=platform.system()))

    async def connector(request: Request) -> Response:
        return await asked(request=request, read=check_connector)

    async def routes(request: Request) -> Response:
        return await asked(request=request, read=read_settings_routes)

    async def preview(request: Request) -> Response:
        return await asked(request=request, read=preview_copy)

    return [
        Route("/api/network/upkeep/service", service),
        Route("/api/network/upkeep/connector", connector, methods=["POST"]),
        Route("/api/network/upkeep/routes", routes, methods=["POST"]),
        Route("/api/network/upkeep/routes/preview", preview, methods=["POST"]),
    ]
