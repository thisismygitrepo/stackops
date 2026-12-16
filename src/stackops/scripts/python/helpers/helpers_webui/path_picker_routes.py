from pathlib import Path

from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, Response
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.path_picker_browse import PickerProblem, list_folder, read_places, resolve_typed, suggest_entries
from stackops.scripts.python.helpers.helpers_webui.path_picker_constants import MEASURE_LIMIT
from stackops.scripts.python.helpers.helpers_webui.path_picker_drops import batch_file_target, remove_batch, start_batch
from stackops.scripts.python.helpers.helpers_webui.path_picker_frequent import frequent_places, suggest_frequent
from stackops.scripts.python.helpers.helpers_webui.path_picker_locate import locate_items, parse_locate_request
from stackops.scripts.python.helpers.helpers_webui.path_picker_preview import media_file, preview_file
from stackops.scripts.python.helpers.helpers_webui.security_paths import measure_path


# What the path picker reads and writes, all under /api/path-picker/ (`web_assets/app/scripts/path_picker/`). It lists folders, completes a typed
# path, offers the folders visited most, says what sits at a path, shows what a file holds, and finds where a dropped file lives on this machine. The one thing it writes is a copy of a dropped file
# whose original was not found, into a folder of its own under the dropped root, which is also the only thing it removes.
def path_picker_routes() -> list[Route]:
    def answer(result: object) -> Response:
        match result:
            case PickerProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case _:
                return JSONResponse(result)

    def suggest(request: Request) -> Response:
        asked = request.query_params
        kind = asked.get("kind", "any")
        entries = suggest_entries(text=asked.get("text", ""), base_directory=asked.get("base", ""), kind="file" if kind == "file" else "folder" if kind == "folder" else "any")
        # Folders visited often follow what the folder itself holds: they are a way to get somewhere, whatever is picked in the end.
        return answer({"entries": [*entries, *suggest_frequent(text=asked.get("text", ""), base_directory=asked.get("base", ""), taken=entries)]})

    def listing(request: Request) -> Response:
        return answer(list_folder(text=request.query_params.get("path", ""), base_directory=request.query_params.get("base", "")))

    def places(request: Request) -> Response:
        found = read_places(base_directory=request.query_params.get("base", ""))
        return answer({"places": found, "frequent": frequent_places(places=found)})

    def look(request: Request) -> Response:
        return answer(measure_path(resolve_typed(request.query_params.get("path", ""), base_directory=request.query_params.get("base", "")), limit=MEASURE_LIMIT))

    def preview(request: Request) -> Response:
        return answer(preview_file(resolve_typed(request.query_params.get("path", ""), base_directory=request.query_params.get("base", ""))))

    def media(request: Request) -> Response:
        found = media_file(resolve_typed(request.query_params.get("path", ""), base_directory=request.query_params.get("base", "")))
        return answer(found) if isinstance(found, PickerProblem) else FileResponse(found[0], media_type=found[1])

    async def locate(request: Request) -> Response:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send what was dropped as application/json."}, status_code=415)
        parsed = parse_locate_request(await request.json())
        return answer(parsed if isinstance(parsed, PickerProblem) else {"found": locate_items(parsed)})

    async def drop_start(request: Request) -> Response:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the size of the drop as application/json."}, status_code=415)
        return answer(start_batch(await request.json()))

    async def drop_file(request: Request) -> Response:
        target = batch_file_target(batch=request.path_params["batch"], relative=request.query_params.get("path", ""))
        if isinstance(target, PickerProblem):
            return answer(target)
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("xb") as destination:
            async for chunk in request.stream():
                destination.write(chunk)
        return JSONResponse({"path": str(target), "size": Path(target).stat().st_size}, status_code=201)

    def drop_remove(request: Request) -> Response:
        return answer(remove_batch(batch=request.path_params["batch"]))

    return [
        Route("/api/path-picker/suggest", suggest),
        Route("/api/path-picker/list", listing),
        Route("/api/path-picker/places", places),
        Route("/api/path-picker/look", look),
        Route("/api/path-picker/preview", preview),
        Route("/api/path-picker/file", media),
        Route("/api/path-picker/locate", locate, methods=["POST"]),
        Route("/api/path-picker/drops", drop_start, methods=["POST"]),
        Route("/api/path-picker/drops/{batch}/file", drop_file, methods=["PUT"]),
        Route("/api/path-picker/drops/{batch}", drop_remove, methods=["DELETE"]),
    ]
