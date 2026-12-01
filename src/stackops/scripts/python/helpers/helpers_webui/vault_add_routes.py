from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.vault_add_save import add_vault_secret
from stackops.scripts.python.helpers.helpers_webui.vault_add_state import read_add_state
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem


# What Add a secret (`devops vault add`) reads and changes: the vault files a secret can go to with the logins they hold, by label only, and the
# save itself. What is typed into the view travels in the body of the save and nowhere else: it is never part of an address, and nothing here logs.
def vault_add_routes(working_directory: str) -> list[Route]:
    def answer(result: object) -> JSONResponse:
        match result:
            case VaultProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case _:
                return JSONResponse(result)

    def state(request: Request) -> JSONResponse:
        return answer(read_add_state(base_directory=request.query_params.get("base", working_directory)))

    async def save(request: Request) -> JSONResponse:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the secret as application/json."}, status_code=415)
        return answer(await run_in_threadpool(add_vault_secret, await request.json()))

    return [
        Route("/api/vault/add/state", state),
        Route("/api/vault/add/save", save, methods=["POST"]),
    ]
