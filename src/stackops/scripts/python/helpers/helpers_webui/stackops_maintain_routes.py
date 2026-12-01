import shutil

from starlette.requests import Request
from starlette.responses import JSONResponse, RedirectResponse, Response
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.machine_update_latest import BranchAnswer, IndexAnswer, latest_release
from stackops.scripts.python.helpers.helpers_webui.stackops_maintain_constants import GRAPH_REPORT_NAME
from stackops.scripts.python.helpers.helpers_webui.stackops_maintain_docker import read_docker_view
from stackops.scripts.python.helpers.helpers_webui.stackops_maintain_files import read_build_tools
from stackops.scripts.python.helpers.helpers_webui.stackops_maintain_release import read_release_plan
from stackops.scripts.python.helpers.helpers_webui.stackops_maintain_signin import check_sign_in, read_sign_in_list
from stackops.scripts.python.helpers.helpers_webui.stackops_maintain_source import read_bench_state

NO_FOLDER = "StackOps runs here from an installed package, so there is no source folder to read."


# What the release and build view of the StackOps itself page reads and changes beyond what its commands print. Its routes sit under /api/stackops/maintain.
# Every route but one only reads, and each reads one part of the view so the view can show the quick parts first: where the source folder
# stands, the newest version on the package index (the network, kept for a while), what a release would rewrite, the generated files, docker
# and its images, and the names in the vault that could sign in to a registry. The commands themselves run as tasks, like any other.
# The one that writes copies the built architecture graph into the folder the web UI serves reports from and sends the browser there: the
# command's own preview opens a browser on the machine that runs it, and this opens the page in the tab the person is already in.
def stackops_maintain_routes() -> list[Route]:
    answers: dict[str, IndexAnswer | BranchAnswer] = {}

    def state(_request: Request) -> JSONResponse:
        return JSONResponse(read_bench_state())

    def latest(request: Request) -> JSONResponse:
        from stackops.scripts.python.helpers.helpers_devops.cli_self_repo import developer_repo_root
        from stackops.scripts.python.helpers.helpers_devops.stackops_release import read_stackops_project

        root = developer_repo_root()
        if root is None:
            return JSONResponse({"error": NO_FOLDER}, status_code=409)
        try:
            version = str(read_stackops_project(repo_root=root).get("version", ""))
        except (OSError, ValueError):
            version = ""
        return JSONResponse(latest_release(installed_version=version, fresh=request.query_params.get("fresh") == "1", answers=answers))

    def release(_request: Request) -> JSONResponse:
        from stackops.scripts.python.helpers.helpers_devops.cli_self_repo import developer_repo_root

        root = developer_repo_root()
        return JSONResponse({"error": NO_FOLDER}, status_code=409) if root is None else JSONResponse(read_release_plan(root=root))

    def files(_request: Request) -> JSONResponse:
        from stackops.scripts.python.helpers.helpers_devops.cli_self_repo import developer_repo_root
        from stackops.utils.source_of_truth import REPO_ROOT

        root = developer_repo_root()
        if root is None:
            return JSONResponse({"error": NO_FOLDER}, status_code=409)
        return JSONResponse({"tools": read_build_tools(root=root, runs_from_folder=REPO_ROOT.resolve() == root.resolve())})

    def graph(_request: Request) -> Response:
        from stackops.architecture_graph.cli import DEFAULT_OUTPUT_PATH
        from stackops.scripts.python.helpers.helpers_devops.cli_self_repo import developer_repo_root
        from stackops.utils.source_of_truth import HTML_REPORTS_ROOT

        root = developer_repo_root()
        if root is None or not root.joinpath(DEFAULT_OUTPUT_PATH).is_file():
            return JSONResponse({"error": "The architecture graph has not been built yet."}, status_code=404)
        HTML_REPORTS_ROOT.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(root.joinpath(DEFAULT_OUTPUT_PATH), HTML_REPORTS_ROOT / GRAPH_REPORT_NAME)
        return RedirectResponse(f"""/reports/{GRAPH_REPORT_NAME}""", status_code=303)

    def docker(_request: Request) -> JSONResponse:
        from stackops.scripts.python.helpers.helpers_devops.cli_self_repo import developer_repo_root

        root = developer_repo_root()
        return JSONResponse({"error": NO_FOLDER}, status_code=409) if root is None else JSONResponse(read_docker_view(root=root))

    def sign_ins(_request: Request) -> JSONResponse:
        return JSONResponse(read_sign_in_list())

    def sign_in(request: Request) -> JSONResponse:
        asked = request.query_params
        return JSONResponse(check_sign_in(name=asked.get("name", ""), account=asked.get("account", ""), secret=asked.get("secret", ""), token_key=asked.get("key", "")))

    return [
        Route("/api/stackops/maintain/state", state),
        Route("/api/stackops/maintain/latest", latest),
        Route("/api/stackops/maintain/release", release),
        Route("/api/stackops/maintain/files", files),
        Route("/api/stackops/maintain/graph", graph),
        Route("/api/stackops/maintain/docker", docker),
        Route("/api/stackops/maintain/sign-ins", sign_ins),
        Route("/api/stackops/maintain/sign-in", sign_in),
    ]
