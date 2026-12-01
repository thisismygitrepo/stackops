from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_candidates import SecretSelectors
from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_support import clean_optional_selector, clean_selector_values
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_rotate_list import SOURCE_KINDS, VaultRotateWanted, read_rotate_view
from stackops.scripts.python.helpers.helpers_webui.vault_rotate_save import read_present_value, save_rotation

# A value on its way to the person who asked for it is not for the browser to keep.
UNKEPT = {"Cache-Control": "no-store"}


# What Replace a secret reads and changes (`devops vault rotate`): every secret with its rotation record and which of them the caller's
# selection matches, one present value when the person asks to see or copy it, and the replacement itself. A secret is named by its file's
# `source`, its place in that file and the version of the file the view was shown. New values arrive in the body of the save and are never
# logged or sent back.
def vault_rotate_routes(working_directory: str) -> list[Route]:
    def answer(result: object, headers: dict[str, str]) -> JSONResponse:
        match result:
            case VaultProblem():
                return JSONResponse({"error": result.message}, status_code=result.status, headers=headers)
            case _:
                return JSONResponse(result, headers=headers)

    def secrets(request: Request) -> JSONResponse:
        asked = request.query_params
        kind = SOURCE_KINDS.get(asked.get("source", "").casefold())
        if kind is None:
            return JSONResponse({"error": "`source` must be workspace, user or all."}, status_code=400)
        selectors = SecretSelectors(
            login_name=clean_optional_selector(asked.get("name")),
            secret_name=clean_optional_selector(asked.get("secret_name")),
            tags=clean_selector_values(asked.getlist("tag")),
            login_tags=clean_selector_values(asked.getlist("login_tag")),
            secret_tags=clean_selector_values(asked.getlist("secret_tag")),
            scopes=clean_selector_values(asked.getlist("scope")),
            keys=clean_selector_values(asked.getlist("key")),
        )
        wanted = VaultRotateWanted(kind=kind, terms=tuple(asked.getlist("term")), selectors=selectors)
        return answer(read_rotate_view(base_directory=asked.get("base", working_directory), wanted=wanted), headers={})

    def value(request: Request) -> JSONResponse:
        asked = request.query_params
        return answer(
            read_present_value(
                base_directory=asked.get("base", working_directory), source=asked.get("source", ""), version=asked.get("version", ""),
                index=asked.get("index", ""), secret_index=asked.get("secret_index", ""), key=asked.get("key", ""),
            ),
            headers=UNKEPT,
        )

    async def save(request: Request) -> JSONResponse:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the request as application/json."}, status_code=415)
        return answer(await run_in_threadpool(save_rotation, await request.json()), headers={})

    return [
        Route("/api/vault/rotate/secrets", secrets),
        Route("/api/vault/rotate/value", value),
        Route("/api/vault/rotate/save", save, methods=["POST"]),
    ]
