from collections.abc import Callable
from dataclasses import asdict
from pathlib import Path

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.cloud_mount_actions import end_mount, open_mount, start_background_mount
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_model import EndedMount, MountProblem, OpenedMount, StartedMount
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_place import check_mount_place
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_state import read_mount_state

type MountChange = Callable[[object], StartedMount | EndedMount | OpenedMount | MountProblem]


# What the Mount cloud storage page reads and does (`cloud mount`): the cloud accounts with where each is mounted now and what keeps it
# there, what a mount needs on this machine, and what sits where a mount should appear. A background mount is started here, in this process,
# with the command's own launcher, since the command prints its receipt for a terminal; one kept in a terminal session is started by the
# page as a run in the Activity panel. Ending a mount and showing its folder are done here too. No key, token or password of an account is
# read into an answer.
def cloud_mount_routes() -> list[Route]:
    def answer(result: object) -> JSONResponse:
        match result:
            case MountProblem():
                return JSONResponse({"error": result.message, **{key: value for key, value in asdict(result).items() if key not in ("status", "message")}}, status_code=result.status)
            case _:
                return JSONResponse(result)

    def state(_request: Request) -> JSONResponse:
        return answer(read_mount_state())

    def place(request: Request) -> JSONResponse:
        names = [name for name in request.query_params.get("names", "").split(",") if name]
        return answer(check_mount_place(text=request.query_params.get("path", ""), base_directory=request.query_params.get("base", str(Path.home())), names=names))

    def changing(change: MountChange) -> Callable[[Request], object]:
        async def endpoint(request: Request) -> JSONResponse:
            if request.headers.get("content-type") != "application/json":
                return JSONResponse({"error": "Send the request as application/json."}, status_code=415)
            return answer(await run_in_threadpool(change, await request.json()))

        return endpoint

    return [
        Route("/api/cloud/mount/state", state),
        Route("/api/cloud/mount/place", place),
        Route("/api/cloud/mount/start", changing(start_background_mount), methods=["POST"]),
        Route("/api/cloud/mount/unmount", changing(end_mount), methods=["POST"]),
        Route("/api/cloud/mount/open", changing(open_mount), methods=["POST"]),
    ]
