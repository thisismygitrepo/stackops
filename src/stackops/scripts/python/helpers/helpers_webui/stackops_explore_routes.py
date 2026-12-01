from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.runs import build_run_environment
from stackops.scripts.python.helpers.helpers_webui.stackops_explore_commands import read_commands_view
from stackops.scripts.python.helpers.helpers_webui.stackops_explore_explain import explain_name
from stackops.scripts.python.helpers.helpers_webui.stackops_explore_python_api import read_api_summary, read_api_view

NAME_LIMIT = 300


# What the command and Python API explorers of the StackOps itself page read beyond what their commands print. Their routes sit under /api/stackops/explore.
# Both graphs are read here, in the server, with the helpers the commands use: the commands print for a terminal or open a picker, and the
# Python API ones write a temporary copy of the graph on every call. Nothing here writes a file. The exports go through the commands themselves.
def stackops_explore_routes() -> list[Route]:
    def commands(_request: Request) -> JSONResponse:
        return JSONResponse(read_commands_view(run_path=build_run_environment(interactive=True).get("PATH", "")))

    def python_api(_request: Request) -> JSONResponse:
        return JSONResponse(read_api_view(run_path=build_run_environment(interactive=True).get("PATH", "")))

    def python_api_summary(_request: Request) -> JSONResponse:
        return JSONResponse(read_api_summary())

    def python_api_explain(request: Request) -> JSONResponse:
        name = request.query_params.get("name", "").strip()
        if not name or len(name) > NAME_LIMIT or not all(part.isidentifier() for part in name.split(".")):
            return JSONResponse({"error": "Type a dotted Python name, such as stackops.utils.code.run_shell_script."}, status_code=400)
        return JSONResponse(explain_name(name=name))

    return [
        Route("/api/stackops/explore/commands", commands),
        Route("/api/stackops/explore/python-api", python_api),
        Route("/api/stackops/explore/python-api/summary", python_api_summary),
        Route("/api/stackops/explore/python-api/explain", python_api_explain),
    ]
