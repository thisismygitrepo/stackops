from collections.abc import Callable

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_search_bundles import read_search_bundles
from stackops.scripts.python.helpers.helpers_webui.vault_search_match import VaultSearchMatches, VaultSearchValue, match_search_bundles, read_search_value

type VaultSearchAsk = Callable[[object], VaultSearchMatches | VaultSearchValue | VaultProblem]


# What "Search the vault" reads: every secret of every vault file as labels (`bundles`), which of them a search selects (`matches`), and one
# value the person asked to see or copy (`value`). The selecting is `devops vault search`'s own code, run in this process, since the command
# prints its matches for a terminal. Nothing here changes a file. `matches` and `value` are POST so that what was typed, and which value was
# asked for, are in no address and no log; a value itself is only ever in the answer to `value`.
def vault_search_routes(working_directory: str) -> list[Route]:
    def answer(result: object) -> JSONResponse:
        match result:
            case VaultProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case _:
                return JSONResponse(result)

    def bundles(request: Request) -> JSONResponse:
        return answer(read_search_bundles(base_directory=request.query_params.get("base", working_directory)))

    def asking(ask: VaultSearchAsk) -> Callable[[Request], object]:
        async def endpoint(request: Request) -> JSONResponse:
            if request.headers.get("content-type") != "application/json":
                return JSONResponse({"error": "Send the request as application/json."}, status_code=415)
            return answer(await run_in_threadpool(ask, await request.json()))

        return endpoint

    return [
        Route("/api/vault/search/bundles", bundles),
        Route("/api/vault/search/matches", asking(match_search_bundles), methods=["POST"]),
        Route("/api/vault/search/value", asking(read_search_value), methods=["POST"]),
    ]
