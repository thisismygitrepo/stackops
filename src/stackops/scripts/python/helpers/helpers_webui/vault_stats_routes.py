from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_stats_view import read_vault_stats


# What the page "What the vault holds" reads (`devops vault stats`): every vault file of the folder the page works in, down to each secret's
# names, labels and dates. It is read in this process with the vault's own loader, since the command prints tables of totals and the page
# also shows which login each figure is about. Nothing here sends or logs a value.
def vault_stats_routes(working_directory: str) -> list[Route]:
    def holds(request: Request) -> JSONResponse:
        result = read_vault_stats(base_directory=request.query_params.get("base", working_directory))
        match result:
            case VaultProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case _:
                return JSONResponse(result)

    return [Route("/api/vault/stats/holds", holds)]
