from collections.abc import Callable
from pathlib import Path
from typing import TypedDict, cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_path_constants import CUSTOM_PLACE
from stackops.scripts.python.helpers.helpers_webui.vault_path_file import describe_file
from stackops.scripts.python.helpers.helpers_webui.vault_path_git import VaultPathGit, keep_out_of_git
from stackops.scripts.python.helpers.helpers_webui.vault_path_places import place_path, read_vault_places
from stackops.secrets.writer import PRIVATE_SECRETS_FILE_MODE


class VaultPathChanged(TypedDict):
    path: str


type VaultPathChange = Callable[[Path], VaultPathChanged | VaultPathGit | VaultProblem]


# What "Where the vault is kept" reads and changes (`devops vault path`): every place a vault file can live for the folder the page works in,
# with how each is kept, and the two things it can put right on the spot. The command prints three paths per place; the rest is read here,
# with the command's own code deciding the places. A place is named as the command names it, and nothing a vault file holds is read or sent.
def vault_path_routes(working_directory: str) -> list[Route]:
    def answer(result: object) -> JSONResponse:
        match result:
            case VaultProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case _:
                return JSONResponse(result)

    def places(request: Request) -> JSONResponse:
        return answer(read_vault_places(base_directory=request.query_params.get("base", working_directory), custom=request.query_params.get("custom", "")))

    # One change for the file of a named place. A file of the person's own choosing is only touched when it reads as a vault file.
    # `needs_file` is off for a change that also makes sense before the file is created.
    def changing(change: VaultPathChange, needs_file: bool) -> Callable[[Request], object]:
        def changed(body: object) -> VaultPathChanged | VaultPathGit | VaultProblem:
            payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
            base_directory, name, custom = payload.get("base"), payload.get("name"), payload.get("custom", "")
            if not isinstance(base_directory, str) or not isinstance(name, str) or not isinstance(custom, str):
                return VaultProblem(status=400, message="`base`, `name` and `custom` must be text.")
            path = place_path(base_directory=base_directory, name=name, custom=custom)
            match path:
                case VaultProblem():
                    return path
                case None:
                    return VaultProblem(status=404, message=f"""There is no vault place called {name} for this folder.""")
                case Path():
                    if needs_file and not path.is_file():
                        return VaultProblem(status=404, message="That vault file is not there any more. The page is reading the places again.")
                    if name == CUSTOM_PLACE and describe_file(path)["reading"] != "vault":
                        return VaultProblem(status=422, message="That file does not read as a vault file, so it was left alone.")
                    return change(path)

        async def endpoint(request: Request) -> JSONResponse:
            if request.headers.get("content-type") != "application/json":
                return JSONResponse({"error": "Send the request as application/json."}, status_code=415)
            return answer(await run_in_threadpool(changed, await request.json()))

        return endpoint

    def protect(path: Path) -> VaultPathChanged | VaultProblem:
        try:
            path.chmod(PRIVATE_SECRETS_FILE_MODE)
        except OSError as error:
            return VaultProblem(status=422, message=f"""The file's permissions could not be changed. {error}""")
        return {"path": str(path)}

    return [
        Route("/api/vault/path/places", places),
        Route("/api/vault/path/protect", changing(protect, needs_file=True), methods=["POST"]),
        Route("/api/vault/path/ignore", changing(keep_out_of_git, needs_file=False), methods=["POST"]),
    ]
