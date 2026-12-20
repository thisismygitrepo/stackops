import getpass
import mimetypes
import platform
import re
import socket
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from dataclasses import asdict
from pathlib import Path

from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import FileResponse, HTMLResponse, JSONResponse, Response
from starlette.routing import Mount, Route, WebSocketRoute
from starlette.staticfiles import StaticFiles
from starlette.types import ASGIApp
from starlette.websockets import WebSocket

from stackops.scripts.python.helpers.helpers_webui.access_guard import guard_access
from stackops.scripts.python.helpers.helpers_webui.capture import CaptureResult, CaptureTimeout, capture_command
from stackops.scripts.python.helpers.helpers_webui.catalog import ParameterSpec, load_command_parameters, load_command_tree
from stackops.scripts.python.helpers.helpers_webui.constants import CAPTURE_TIMEOUT_SECONDS, PATIENT_CAPTURE_TIMEOUT_SECONDS, REPORT_NAME_PATTERN
from stackops.scripts.python.helpers.helpers_webui.feature_routes import feature_routes
from stackops.scripts.python.helpers.helpers_webui.field_choices import read_field_choices
from stackops.scripts.python.helpers.helpers_webui.machine_desktop_routes import machine_desktop_routes
from stackops.scripts.python.helpers.helpers_webui.machine_shell_registry import ShellRegistry, shutdown_shells
from stackops.scripts.python.helpers.helpers_webui.machine_shell_routes import machine_shell_routes
from stackops.scripts.python.helpers.helpers_webui.novnc_assets import NOVNC_VERSION, resolve_novnc_file
from stackops.scripts.python.helpers.helpers_webui.other_machines_links import MachineLink, close_links
from stackops.scripts.python.helpers.helpers_webui.other_machines_marker import MachineSummary, OpenedFrom
from stackops.scripts.python.helpers.helpers_webui.other_machines_proxy import create_proxy_client, proxy_routes
from stackops.scripts.python.helpers.helpers_webui.other_machines_routes import other_machines_routes
from stackops.scripts.python.helpers.helpers_webui.pages import APP_PAGE, DEVELOPER_PAGE
from stackops.scripts.python.helpers.helpers_webui.run_requests import (
    CaptureRequest,
    RequestProblem,
    RunRequest,
    parse_capture_request,
    parse_run_request,
    resolve_directory,
    suggest_paths,
)
from stackops.scripts.python.helpers.helpers_webui.run_socket import relay_run
from stackops.scripts.python.helpers.helpers_webui.runs import RunRegistry, describe_run, shutdown_runs, start_run, stop_run
from stackops.scripts.python.helpers.helpers_webui.scripts_routes import scripts_routes
from stackops.scripts.python.helpers.helpers_webui.server_restart_control import RestartControl, ServerStart
from stackops.scripts.python.helpers.helpers_webui.software_catalog import load_software_catalog
from stackops.scripts.python.helpers.helpers_webui.software_versions import LatestRelease, SoftwareVersion, VersionProblem, check_software_version
from stackops.scripts.python.helpers.helpers_webui.text_files import FileProblem, TextFile, read_text_file, write_text_file
from stackops.scripts.python.helpers.helpers_webui.vault_routes import vault_routes
from stackops.scripts.python.helpers.helpers_webui.vendor_assets import VENDOR_ASSETS, resolve_vendor_asset
from stackops.utils.schemas.installer.installer_types import InstallerData
from stackops.utils.source_of_truth import HTML_REPORTS_ROOT
from stackops.version import get_stackops_version

WEB_ASSETS_ROOT = Path(__file__).with_name("web_assets")
REPORT_FILE_MATCH = re.compile(REPORT_NAME_PATTERN)


def create_app(token: str, cookie_name: str, stackops_executable: str, working_directory: str, opened_from: OpenedFrom | None, start: ServerStart) -> ASGIApp:
    # On Windows the registry can map .js to text/plain, and a browser refuses to run a module served that way. A no-op on macOS and Linux.
    mimetypes.add_type("text/javascript", ".js")
    mimetypes.add_type("text/css", ".css")
    registry = RunRegistry(stackops_executable=stackops_executable, runs={})
    shell_registry = ShellRegistry(sessions={})
    tree, sources = load_command_tree()
    parameter_cache: dict[str, list[ParameterSpec] | None] = {}
    release_cache: dict[str, LatestRelease] = {}
    installers_by_name: dict[str, InstallerData] = {}
    system_name = platform.system()
    machine_links: dict[str, MachineLink] = {}
    here: MachineSummary = {"name": socket.gethostname().partition(".")[0], "user": getpass.getuser(), "platform": "macOS" if system_name == "Darwin" else system_name}
    bootstrap_payload = {
        "version": get_stackops_version(),
        "user": here["user"],
        "host": socket.gethostname(),
        "platform": here["platform"],
        "home": str(Path.home()),
        "working_directory": working_directory,
        "tree": tree,
        # Set on a web UI that another machine's page started over SSH (`other_machines_links.py`): the page then says so and offers the way back.
        "opened_from": opened_from,
    }

    async def index(_request: Request) -> HTMLResponse:
        return HTMLResponse(APP_PAGE)

    async def developer_index(_request: Request) -> HTMLResponse:
        return HTMLResponse(DEVELOPER_PAGE)

    async def bootstrap(_request: Request) -> JSONResponse:
        return JSONResponse(bootstrap_payload)

    def command_detail(request: Request) -> JSONResponse:
        path = request.query_params.get("path", "")
        source = sources.get(path)
        if source is None:
            return JSONResponse({"error": f"""Unknown command: {path}"""}, status_code=404)
        if path not in parameter_cache:
            parameter_cache[path] = load_command_parameters(source)
        return JSONResponse({"path": path, "parameters": parameter_cache[path]})

    def field_choices(request: Request) -> JSONResponse:
        return JSONResponse({"fields": read_field_choices(path=request.query_params.get("path", ""))})

    def list_paths(request: Request) -> JSONResponse:
        entries = suggest_paths(prefix=request.query_params.get("prefix", ""), base_directory=request.query_params.get("base", working_directory))
        return JSONResponse({"entries": entries})

    def directory(request: Request) -> JSONResponse:
        result = resolve_directory(text=request.query_params.get("path", ""), base_directory=request.query_params.get("base", working_directory))
        match result:
            case RequestProblem():
                return JSONResponse({"error": result.message}, status_code=400)
            case str():
                return JSONResponse({"path": result})

    async def list_runs(_request: Request) -> JSONResponse:
        return JSONResponse({"runs": [describe_run(run) for run in registry.runs.values()]})

    async def create_run(request: Request) -> JSONResponse:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the run request as application/json."}, status_code=415)
        try:
            run_body: object = await request.json()
        except ValueError:
            return JSONResponse({"error": "The run request is not valid JSON."}, status_code=400)
        run_request = parse_run_request(run_body)
        match run_request:
            case RequestProblem():
                return JSONResponse({"error": run_request.message}, status_code=400)
            case RunRequest():
                run = start_run(
                    registry=registry,
                    arguments=run_request.arguments,
                    working_directory=run_request.working_directory,
                    rows=run_request.rows,
                    columns=run_request.columns,
                    interactive=run_request.interactive,
                )
                return JSONResponse(describe_run(run), status_code=201)

    async def capture(request: Request) -> JSONResponse:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the capture request as application/json."}, status_code=415)
        try:
            capture_body: object = await request.json()
        except ValueError:
            return JSONResponse({"error": "The capture request is not valid JSON."}, status_code=400)
        capture_request = parse_capture_request(capture_body)
        match capture_request:
            case RequestProblem():
                return JSONResponse({"error": capture_request.message}, status_code=400)
            case CaptureRequest():
                result = await capture_command(
                    executable=stackops_executable,
                    arguments=capture_request.arguments,
                    working_directory=capture_request.working_directory,
                    timeout_seconds=PATIENT_CAPTURE_TIMEOUT_SECONDS if capture_request.patient else CAPTURE_TIMEOUT_SECONDS,
                    receive=request.receive,
                )
        match result:
            case CaptureTimeout():
                return JSONResponse({"error": f"""This took longer than {result.seconds:.0f} seconds and was stopped."""}, status_code=504)
            case CaptureResult():
                return JSONResponse({"exit_code": result.exit_code, "stdout": result.stdout, "stderr": result.stderr})

    def software(_request: Request) -> JSONResponse:
        catalog = load_software_catalog(installers_by_name=installers_by_name)
        return JSONResponse(catalog, status_code=422 if "error" in catalog else 200)

    def software_version(request: Request) -> JSONResponse:
        result = check_software_version(
            name=request.query_params.get("name", ""), fresh=request.query_params.get("fresh") == "1", release_cache=release_cache, installers_by_name=installers_by_name
        )
        match result:
            case VersionProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case SoftwareVersion():
                return JSONResponse(asdict(result))

    def file_response(result: TextFile | FileProblem) -> JSONResponse:
        match result:
            case FileProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case TextFile():
                return JSONResponse({"path": result.path, "text": result.text, "version": result.version})

    def read_file(request: Request) -> JSONResponse:
        return file_response(read_text_file(path=request.query_params.get("path", "")))

    async def save_file(request: Request) -> JSONResponse:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the file as application/json."}, status_code=415)
        return file_response(write_text_file(body=await request.json()))

    async def stop_run_endpoint(request: Request) -> Response:
        run = registry.runs.get(request.path_params["run_id"])
        if run is None:
            return JSONResponse({"error": "Unknown run."}, status_code=404)
        stop_run(run)
        return Response(status_code=204)

    async def delete_run(request: Request) -> Response:
        # A run that is already gone counts as removed: old finished runs are forgotten unasked, and another tab may have removed it first.
        run = registry.runs.pop(request.path_params["run_id"], None)
        if run is not None:
            stop_run(run)
        return Response(status_code=204)

    async def run_socket(websocket: WebSocket) -> None:
        run = registry.runs.get(websocket.path_params["run_id"])
        if run is None:
            await websocket.close(code=4404)
            return
        await relay_run(websocket=websocket, run=run)

    def report_file(request: Request) -> Response:
        name: str = request.path_params["name"]
        report_path = HTML_REPORTS_ROOT / name
        if REPORT_FILE_MATCH.fullmatch(name) is None or not report_path.is_file():
            return Response(status_code=404)
        return FileResponse(report_path, media_type="text/html")

    def vendor_file(request: Request) -> Response:
        name: str = request.path_params["name"]
        if name not in VENDOR_ASSETS:
            return Response(status_code=404)
        asset = VENDOR_ASSETS[name]
        headers = {"Cache-Control": "no-cache", "ETag": f'''"{asset.sha384}"'''}
        if request.headers.get("if-none-match") == headers["ETag"]:
            return Response(status_code=304, headers=headers)
        return FileResponse(resolve_vendor_asset(name), media_type=asset.media_type, headers=headers)

    async def novnc_file(request: Request) -> Response:
        subpath: str = request.path_params["subpath"]
        try:
            resolved = await run_in_threadpool(resolve_novnc_file, subpath)
        except Exception as error:
            return JSONResponse({"error": f"""Could not load noVNC asset: {error}"""}, status_code=502)
        if resolved is None:
            return Response(status_code=404)
        headers = {"Cache-Control": "no-cache", "ETag": f'''"novnc-{NOVNC_VERSION}-{subpath}"'''}
        if request.headers.get("if-none-match") == headers["ETag"]:
            return Response(status_code=304, headers=headers)
        return FileResponse(resolved, media_type="text/javascript", headers=headers)

    def stop_running_tasks() -> None:
        for run in registry.runs.values():
            stop_run(run)

    proxy_client = create_proxy_client() if opened_from is None else None

    @asynccontextmanager
    async def lifespan(_app: Starlette) -> AsyncGenerator[None]:
        yield
        await shutdown_runs(registry)
        await shutdown_shells(registry=shell_registry)
        await close_links(machine_links)
        if proxy_client is not None:
            await proxy_client.aclose()

    app = Starlette(
        routes=[
            Route("/", index),
            Route("/dev", developer_index),
            Route("/api/bootstrap", bootstrap),
            Route("/api/command", command_detail),
            Route("/api/choices", field_choices),
            Route("/api/paths", list_paths),
            Route("/api/directory", directory),
            Route("/api/capture", capture, methods=["POST"]),
            Route("/api/software", software),
            Route("/api/software/version", software_version),
            Route("/api/file", read_file, methods=["GET"]),
            Route("/api/file", save_file, methods=["PUT"]),
            *vault_routes(working_directory=working_directory),
            *scripts_routes(working_directory=working_directory),
            *feature_routes(),
            *machine_shell_routes(registry=shell_registry, working_directory=working_directory),
            *machine_desktop_routes(),
            # Switcher hook: the machine switcher reads the activity tasks. A sign-in that asks a question runs as one, and a web UI opened from
            # another machine stops itself once none of them is running and no page is open (`other_machines_routes.py`, `other_machines_stay.py`).
            *other_machines_routes(links=machine_links, here=here, opened_from=opened_from, runs=registry.runs),
            *([] if proxy_client is None else proxy_routes(links=machine_links, here=here, client=proxy_client)),
            Route("/api/runs", list_runs, methods=["GET"]),
            Route("/api/runs", create_run, methods=["POST"]),
            Route("/api/runs/{run_id}/stop", stop_run_endpoint, methods=["POST"]),
            Route("/api/runs/{run_id}", delete_run, methods=["DELETE"]),
            WebSocketRoute("/ws/runs/{run_id}", run_socket),
            Route("/reports/{name}", report_file),
            Route("/vendor/{name}", vendor_file),
            Route("/novnc/{subpath:path}", novnc_file, methods=["GET"]),
            Mount("/assets", app=StaticFiles(directory=WEB_ASSETS_ROOT)),
        ],
        lifespan=lifespan,
    )
    # What the restart routes work with (`server_restart_routes.py`): how this server started, and the tasks and other machines that end with it.
    app.state.server_restart = RestartControl(
        start=start,
        count_running_tasks=lambda: sum(run.outcome is None for run in registry.runs.values()),
        stop_running_tasks=stop_running_tasks,
        count_open_machines=lambda: sum(link.session.exit_code is None for link in machine_links.values()),
        phase="idle",
        problem=None,
        flow=None,
        scan=None,
    )
    # The administrator password routes (`sudo_prompt_routes.py`) find a task by its id through this.
    app.state.run_registry = registry
    return guard_access(app=app, token=token, cookie_name=cookie_name)
