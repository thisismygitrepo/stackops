from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.machine_install_folder import read_folder
from stackops.scripts.python.helpers.helpers_webui.machine_install_plan import read_install_plan, read_release
from stackops.scripts.python.helpers.helpers_webui.machine_install_refs import RefsMemory, read_remote_refs
from stackops.scripts.python.helpers.helpers_webui.machine_update_latest import BranchAnswer, IndexAnswer
from stackops.scripts.python.helpers.helpers_webui.path_picker_browse import resolve_typed


# What Machine › Update StackOps reads for installing StackOps and getting its source, beyond what the commands print. Its routes sit under
# /api/machine/install. Four lookups, each of which only reads: what the two commands would work with here, what sits at a folder named for
# the source, which branches and tags the repository has, and whether the release an install asks for is out. The last two ask the network
# and keep the answer for a while. The changes themselves are the CLI commands (`devops self install`, `devops self clone`), run as tasks.
def machine_install_routes() -> list[Route]:
    refs_memory = RefsMemory(answer=None)
    release_answers: dict[str, IndexAnswer | BranchAnswer] = {}

    def plan(_request: Request) -> JSONResponse:
        return JSONResponse(read_install_plan())

    def folder(request: Request) -> JSONResponse:
        typed = request.query_params.get("path", "").strip()
        if typed == "":
            return JSONResponse({"error": "Name the folder as `path`."}, status_code=400)
        return JSONResponse(read_folder(path=resolve_typed(typed, base_directory=request.query_params.get("base", ""))))

    def refs(request: Request) -> JSONResponse:
        return JSONResponse(read_remote_refs(memory=refs_memory, fresh=request.query_params.get("fresh") == "1"))

    def release(request: Request) -> JSONResponse:
        return JSONResponse(read_release(fresh=request.query_params.get("fresh") == "1", answers=release_answers))

    return [
        Route("/api/machine/install/plan", plan),
        Route("/api/machine/install/folder", folder),
        Route("/api/machine/install/refs", refs),
        Route("/api/machine/install/release", release),
    ]
