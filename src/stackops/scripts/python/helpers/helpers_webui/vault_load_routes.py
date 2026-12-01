from collections.abc import Callable

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_load_listing import read_listing
from stackops.scripts.python.helpers.helpers_webui.vault_load_match import LoadMatch, LoadValue, match_handed, read_load_value
from stackops.scripts.python.helpers.helpers_webui.vault_load_plan import LoadPlan, plan_load

type LoadAsk = Callable[[object, str], LoadMatch | LoadValue | LoadPlan | VaultProblem]


# What "Load secrets into a terminal" reads. `list` is every secret of every vault file as labels, with how each value's name stands against
# the others and against the terminal. `match` says which of them a selection in the command's own parameters picks, `value` gives one value
# the person asked to see, and `plan` works out the `devops vault load` run for the ticked secrets, which the page then starts in the Activity
# panel. The selecting and the rules are the command's own code, run in this process. Nothing here changes a file or starts anything.
# The last three are POST so that what was handed over, and which value was asked for, are in no address and no log.
def vault_load_routes(working_directory: str) -> list[Route]:
    def answer(result: object) -> JSONResponse:
        match result:
            case VaultProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case _:
                return JSONResponse(result)

    def listing(request: Request) -> JSONResponse:
        return answer(read_listing(base_directory=request.query_params.get("base", working_directory), custom=request.query_params.get("custom", "")))

    def asking(ask: LoadAsk) -> Callable[[Request], object]:
        async def endpoint(request: Request) -> JSONResponse:
            if request.headers.get("content-type") != "application/json":
                return JSONResponse({"error": "Send the request as application/json."}, status_code=415)
            return answer(await run_in_threadpool(ask, await request.json(), working_directory))

        return endpoint

    return [
        Route("/api/vault/load/list", listing),
        Route("/api/vault/load/match", asking(match_handed), methods=["POST"]),
        Route("/api/vault/load/value", asking(read_load_value), methods=["POST"]),
        Route("/api/vault/load/plan", asking(plan_load), methods=["POST"]),
    ]
