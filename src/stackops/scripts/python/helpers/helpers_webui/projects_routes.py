from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.network_share_overview import ShareProblem, remove_secret, write_secret
from stackops.scripts.python.helpers.helpers_webui.projects_list import preview_register, read_projects
from stackops.scripts.python.helpers.helpers_webui.projects_guard_state import GuardProblem, look_for_copy, read_guard_state, read_guard_target
from stackops.scripts.python.helpers.helpers_webui.projects_versions_compare import VersionProblem, compare_version, preview_checkout
from stackops.scripts.python.helpers.helpers_webui.projects_versions_read import read_version_dates, read_versions


# What the Projects page and its version and guard views read and change beyond what their commands print. Its routes sit under /api/projects.
# The reads are made in-process with the helpers the commands use: the project list with where each project stands, what adding a folder
# would find, the saved versions of a workspace, a version beside the repositories now, the dry run of going back, and what the guard
# command would make of a folder. None of them changes anything. Every run is the CLI
# command as a task. The one thing written here is a password typed in the page: it is put in a private file for the command to read
# (`--password-file`), so it is in no run's arguments, and the page has the file removed once the run is over.
def projects_routes() -> list[Route]:
    def answer(result: object) -> Response:
        match result:
            case VersionProblem() | GuardProblem() | ShareProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case _:
                return JSONResponse(result)

    def projects(_request: Request) -> Response:
        return answer(read_projects())

    def register_preview(request: Request) -> Response:
        return answer(preview_register(directory=request.query_params.get("directory", ""), base_directory=request.query_params.get("base", "~")))

    def versions(request: Request) -> Response:
        return answer(read_versions(directory=request.query_params.get("directory", ""), base_directory=request.query_params.get("base", "~")))

    def version_dates(request: Request) -> Response:
        return answer({"dates": read_version_dates(directory=request.query_params.get("directory", ""), base_directory=request.query_params.get("base", "~"))})

    def version_compare(request: Request) -> Response:
        asked = request.query_params
        return answer(compare_version(directory=asked.get("directory", ""), base_directory=asked.get("base", "~"), version=asked.get("version", "")))

    def version_preview(request: Request) -> Response:
        asked = request.query_params
        return answer(preview_checkout(directory=asked.get("directory", ""), base_directory=asked.get("base", "~"), version=asked.get("version", "")))

    def guard_state(_request: Request) -> Response:
        return answer(read_guard_state())

    def guard_target(request: Request) -> Response:
        asked = request.query_params
        return answer(read_guard_target(path=asked.get("path", ""), base_directory=asked.get("base", "~"), cloud=asked.get("cloud", "")))

    def guard_copy(request: Request) -> Response:
        return answer(look_for_copy(cloud=request.query_params.get("cloud", ""), remote_path=request.query_params.get("path", "")))

    async def secret_write(request: Request) -> Response:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the password as application/json."}, status_code=415)
        return answer(write_secret(await request.json()))

    def secret_remove(request: Request) -> Response:
        return answer(remove_secret(path=request.query_params.get("path", "")))

    return [
        Route("/api/projects/list", projects),
        Route("/api/projects/register/preview", register_preview),
        Route("/api/projects/versions", versions),
        Route("/api/projects/versions/dates", version_dates),
        Route("/api/projects/versions/compare", version_compare),
        Route("/api/projects/versions/preview", version_preview),
        Route("/api/projects/guard", guard_state),
        Route("/api/projects/guard/repository", guard_target),
        Route("/api/projects/guard/copy", guard_copy),
        Route("/api/projects/secret", secret_write, methods=["POST"]),
        Route("/api/projects/secret", secret_remove, methods=["DELETE"]),
    ]
