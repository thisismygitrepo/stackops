from pathlib import Path

from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, Response
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.path_picker_browse import resolve_typed
from stackops.scripts.python.helpers.helpers_webui.stackops_guide_docs import read_docs_state
from stackops.scripts.python.helpers.helpers_webui.stackops_guide_readme import read_readme, resolve_picture
from stackops.scripts.python.helpers.helpers_webui.stackops_offline_receipt import read_installers
from stackops.scripts.python.helpers.helpers_webui.stackops_offline_sizes import read_offline_sizes
from stackops.scripts.python.helpers.helpers_webui.stackops_offline_state import read_offline_state, read_offline_targets, read_upload_place


# What the readme, documentation and offline installer views of the StackOps itself page read and change beyond what their commands print. Their routes sit under /api/stackops/guide.
# Every one of them only reads. The docs server, a download and a build are the CLI commands themselves, run as tasks, and what a task
# left behind is read from the disk afterwards (the installers of a folder).
def stackops_guide_routes() -> list[Route]:
    def readme(_request: Request) -> JSONResponse:
        return JSONResponse(read_readme())

    def picture(request: Request) -> Response:
        found = resolve_picture(relative=request.query_params.get("path", ""))
        if found is None:
            return Response(status_code=404)
        return FileResponse(found[0], media_type=found[1], headers={"X-Content-Type-Options": "nosniff"})

    def docs(_request: Request) -> JSONResponse:
        return JSONResponse(read_docs_state())

    def offline_state(_request: Request) -> JSONResponse:
        return JSONResponse(read_offline_state())

    def offline_targets(_request: Request) -> JSONResponse:
        return JSONResponse(read_offline_targets())

    def offline_sizes(_request: Request) -> JSONResponse:
        return JSONResponse(read_offline_sizes())

    def named_folder(request: Request) -> Path | None:
        typed = request.query_params.get("folder", "").strip()
        return None if typed == "" else resolve_typed(typed, base_directory=request.query_params.get("base", ""))

    def offline_installers(request: Request) -> JSONResponse:
        folder = named_folder(request)
        if folder is None:
            return JSONResponse({"error": "Name the folder as `folder`."}, status_code=400)
        return JSONResponse(read_installers(folder=folder))

    def offline_upload_place(request: Request) -> JSONResponse:
        folder = named_folder(request)
        if folder is None:
            return JSONResponse({"error": "Name the folder as `folder`."}, status_code=400)
        return JSONResponse(read_upload_place(folder=folder))

    return [
        Route("/api/stackops/guide/readme", readme),
        Route("/api/stackops/guide/readme/picture", picture),
        Route("/api/stackops/guide/docs", docs),
        Route("/api/stackops/guide/offline/state", offline_state),
        Route("/api/stackops/guide/offline/targets", offline_targets),
        Route("/api/stackops/guide/offline/sizes", offline_sizes),
        Route("/api/stackops/guide/offline/installers", offline_installers),
        Route("/api/stackops/guide/offline/upload-place", offline_upload_place),
    ]
