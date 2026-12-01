from collections.abc import Callable

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.vault_delete_apply import plan_removal, remove_from_vault
from stackops.scripts.python.helpers.helpers_webui.vault_delete_model import VaultRemovalReceipt
from stackops.scripts.python.helpers.helpers_webui.vault_delete_tree import read_delete_tree
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem


# What the Remove a secret view reads and changes (`devops vault delete`): the vault files as a tree of names to tick, what removing the ticked
# things would do, and the removal itself, done with the command's own code. A file is named the way the Vault page names it, by `source`, for
# the folder the page works in. Nothing here reads, sends or logs a value.
def vault_delete_routes(working_directory: str) -> list[Route]:
    def answer(result: object) -> JSONResponse:
        match result:
            case VaultProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case _:
                return JSONResponse(result)

    def tree(request: Request) -> JSONResponse:
        return answer(read_delete_tree(base_directory=request.query_params.get("base", working_directory), preset_text=request.query_params.get("preset", "")))

    # The plan is asked with POST as well, though it changes nothing: what is ticked is too much for an address.
    def posted(work: Callable[[object], VaultRemovalReceipt | VaultProblem]) -> Callable[[Request], object]:
        async def endpoint(request: Request) -> JSONResponse:
            if request.headers.get("content-type") != "application/json":
                return JSONResponse({"error": "Send the request as application/json."}, status_code=415)
            return answer(await run_in_threadpool(work, await request.json()))

        return endpoint

    return [
        Route("/api/vault/delete/tree", tree),
        Route("/api/vault/delete/plan", posted(plan_removal), methods=["POST"]),
        Route("/api/vault/delete/remove", posted(remove_from_vault), methods=["POST"]),
    ]
