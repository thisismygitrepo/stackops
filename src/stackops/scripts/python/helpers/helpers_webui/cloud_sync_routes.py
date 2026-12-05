import asyncio

from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.cloud_sync_clouds import list_cloud_folder, read_clouds
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_plan import PlanRequest, parse_plan_request, read_plan
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_rclone import RcloneJob, SyncProblem, stop_rclone
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_sides import CLOUD_NAME, CloudSide, read_sides
from stackops.utils.cloud.defaults import resolve_cloud_root


# What "Keep a folder in sync" reads before a run: the cloud accounts rclone has, what a folder of one holds, what a source and a target name,
# and what a sync of the two would copy, replace and delete. None of it changes anything on this machine or in a cloud: the preview is rclone's
# own trial run, and the sync itself is `cloud sync`, run as a task. The preview is a POST because it can take as long as the folders are big
# and is given up on when the page stops waiting, which stops rclone.
def cloud_sync_routes() -> list[Route]:
    def answer(result: object) -> JSONResponse:
        match result:
            case SyncProblem():
                return JSONResponse({"error": result.message, "kind": result.kind}, status_code=result.status)
            case _:
                return JSONResponse(result)

    def clouds(_request: Request) -> JSONResponse:
        return answer(read_clouds())

    def folders(request: Request) -> JSONResponse:
        cloud = request.query_params.get("cloud", "")
        if CLOUD_NAME.fullmatch(cloud) is None:
            return answer(SyncProblem(status=400, kind="bad_request", message="Name the cloud whose folder to read."))
        return answer(list_cloud_folder(CloudSide(cloud=cloud, path=request.query_params.get("path", "").strip("/"))))

    def sides(request: Request) -> JSONResponse:
        asked = request.query_params
        try:
            root = resolve_cloud_root(root=asked.get("root"))
        except ValueError as error:
            return answer(SyncProblem(status=422, kind="failed", message=str(error)))
        return answer(read_sides(source=asked.get("source", ""), target=asked.get("target", ""), root=root, base_directory=asked.get("base", "~")))

    async def preview(request: Request) -> JSONResponse:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the request as application/json."}, status_code=415)
        asked = parse_plan_request(await request.json())
        match asked:
            case SyncProblem():
                return answer(asked)
            case PlanRequest():
                job = RcloneJob(process=None, stopped=False)
        planning = asyncio.create_task(asyncio.to_thread(read_plan, job, asked))
        leaving = asyncio.ensure_future(request.receive())  # The body is already read, so the next message is the page dropping the request.
        try:
            await asyncio.wait({planning, leaving}, return_when=asyncio.FIRST_COMPLETED)
        except asyncio.CancelledError:  # A stopping server cancels requests still in flight.
            pass
        if not planning.done():
            stop_rclone(job)
        leaving.cancel()
        return answer(await planning)

    return [
        Route("/api/cloud/sync/clouds", clouds),
        Route("/api/cloud/sync/folders", folders),
        Route("/api/cloud/sync/sides", sides),
        Route("/api/cloud/sync/preview", preview, methods=["POST"]),
    ]
