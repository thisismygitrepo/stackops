from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.network_tools_model import ToolsProblem
from stackops.scripts.python.helpers.helpers_webui.network_tools_ssh_port import probe_local_port, read_ssh_port
from stackops.scripts.python.helpers.helpers_webui.network_tools_warp import check_addresses, read_exclusions
from stackops.scripts.python.helpers.helpers_webui.network_tools_wsl import read_wsl_overview
from stackops.scripts.python.helpers.helpers_webui.network_tools_wsl_windows import check_port_spec, read_windows_side


# What the SSH port, WARP exclusion and WSL views of the Network page read beyond what their commands print. Their routes sit under
# /api/network/tools. Every one of them only reads this machine or checks what was typed: the changes themselves are made by the CLI
# commands, which the views start as tasks to watch, because those commands ask for the administrator's password themselves.
def network_tools_routes() -> list[Route]:
    def answer(result: object) -> Response:
        match result:
            case ToolsProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case _:
                return JSONResponse(result)

    def ssh_port(_request: Request) -> Response:
        return answer(read_ssh_port())

    def port(request: Request) -> Response:
        return answer(probe_local_port(text=request.query_params.get("port", "")))

    def warp_exclusions(_request: Request) -> Response:
        return answer(read_exclusions())

    async def warp_check(request: Request) -> Response:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the addresses to check as application/json."}, status_code=415)
        return answer(check_addresses(await request.json()))

    def wsl(request: Request) -> Response:
        return answer(read_wsl_overview(windows_username=request.query_params.get("user") or None))

    async def wsl_windows(_request: Request) -> Response:
        # Windows takes its time to answer, which must not hold up the server's other answers.
        return answer(await run_in_threadpool(read_windows_side))

    def wsl_ports(request: Request) -> Response:
        return answer(check_port_spec(text=request.query_params.get("ports", "")))

    return [
        Route("/api/network/tools/ssh-port", ssh_port),
        Route("/api/network/tools/port", port),
        Route("/api/network/tools/warp/exclusions", warp_exclusions),
        Route("/api/network/tools/warp/check", warp_check, methods=["POST"]),
        Route("/api/network/tools/wsl", wsl),
        Route("/api/network/tools/wsl/windows", wsl_windows),
        Route("/api/network/tools/wsl/ports", wsl_ports),
    ]
