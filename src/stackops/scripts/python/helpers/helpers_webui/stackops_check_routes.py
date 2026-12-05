from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.webui_check_state import read_check_state


# What the web UI check view of the StackOps itself page reads beyond what its command prints. Its routes sit under /api/stackops/check.
# The one route only reads: whether the programs the check needs are here, and the result its last run left behind. The check itself is the
# command `devops self check-webui`, run as a task like any other.
def stackops_check_routes() -> list[Route]:
    def state(_request: Request) -> JSONResponse:
        return JSONResponse(read_check_state())

    return [Route("/api/stackops/check/state", state)]
