from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_init_create import create_at_place, look_at_place
from stackops.scripts.python.helpers.helpers_webui.vault_init_places import read_init_places


# What "Create a vault file" reads and changes (`devops vault init`): every place a vault file can be for the folder the app works in and what
# stands there now, the same for a path of the person's choosing, and the creation itself. They read in this process with the command's own
# code, since the command prints two paths and nothing else. Nothing here reads, sends or logs a value: a file that is there is only counted.
def vault_init_routes(working_directory: str) -> list[Route]:
    def answer(result: object) -> JSONResponse:
        match result:
            case VaultProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case _:
                return JSONResponse(result)

    def places(request: Request) -> JSONResponse:
        return answer(read_init_places(base_directory=request.query_params.get("base", working_directory)))

    def place(request: Request) -> JSONResponse:
        return answer(look_at_place(base_directory=request.query_params.get("base", working_directory), text=request.query_params.get("path", "")))

    async def create(request: Request) -> JSONResponse:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the request as application/json."}, status_code=415)
        return answer(await run_in_threadpool(create_at_place, await request.json()))

    return [
        Route("/api/vault/init/places", places),
        Route("/api/vault/init/place", place),
        Route("/api/vault/init/create", create, methods=["POST"]),
    ]
