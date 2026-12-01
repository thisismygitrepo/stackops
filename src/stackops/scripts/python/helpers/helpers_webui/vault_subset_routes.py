from pathlib import Path

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_store import MOVED_ON
from stackops.scripts.python.helpers.helpers_webui.vault_subset_copy import copy_vault_subset
from stackops.scripts.python.helpers.helpers_webui.vault_subset_source import read_subset_source, resolve_subset_source
from stackops.scripts.python.helpers.helpers_webui.vault_subset_target import look_at_subset_target


# What "Copy part of the vault" reads and changes (`devops vault subset`): the logins of a vault file of the person's own choosing to copy
# from, what stands at the place a copy would go to and which of the logins it already holds, and the copy itself. The file copied from is
# named the way the Vault page names it, by `source`, or by its path in `custom`. Labels and counts are sent, never a value.
def vault_subset_routes(working_directory: str) -> list[Route]:
    def answer(result: object) -> JSONResponse:
        match result:
            case VaultProblem():
                # `moved` tells a refusal because the file copied from changed apart from any other, so the page reads that file again.
                return JSONResponse({"error": result.message, "moved": result.message == MOVED_ON}, status_code=result.status)
            case _:
                return JSONResponse(result)

    def source(request: Request) -> JSONResponse:
        return answer(read_subset_source(base_directory=request.query_params.get("base", working_directory), text=request.query_params.get("path", "")))

    def target(request: Request) -> JSONResponse:
        asked = request.query_params
        base_directory = asked.get("base", working_directory)
        source_path = resolve_subset_source(base_directory=base_directory, source=asked.get("source", ""), custom=asked.get("custom", ""))
        match source_path:
            case VaultProblem():
                return answer(source_path)
            case Path():
                return answer(look_at_subset_target(base_directory=base_directory, source_path=source_path, text=asked.get("path", "")))

    async def copy(request: Request) -> JSONResponse:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the request as application/json."}, status_code=415)
        return answer(await run_in_threadpool(copy_vault_subset, await request.json()))

    return [
        Route("/api/vault/subset/source", source),
        Route("/api/vault/subset/target", target),
        Route("/api/vault/subset/copy", copy, methods=["POST"]),
    ]
