from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.cloud_copy_listing import ListingProblem, RemotePlace, list_remote_folder, measure_remote_folder, parse_place
from stackops.scripts.python.helpers.helpers_webui.cloud_copy_password import PasswordOffer, PasswordRefusal, offer_password
from stackops.scripts.python.helpers.helpers_webui.cloud_copy_state import read_copy_locks, read_copy_state


# What "Upload or download" reads before a run: the cloud accounts rclone has, what a folder of one holds, how much a folder there holds, and
# what locking can use on this machine. None of these changes anything in the cloud or on this machine: the copy itself is `cloud copy`, run
# as a task. The one POST takes a typed password on its way to that task, so it is never one of the task's arguments.
def cloud_copy_routes() -> list[Route]:
    async def state(_request: Request) -> JSONResponse:
        return JSONResponse(await run_in_threadpool(read_copy_state))

    async def locks(_request: Request) -> JSONResponse:
        return JSONResponse(await run_in_threadpool(read_copy_locks))

    def place_of(request: Request) -> RemotePlace | ListingProblem:
        return parse_place(remote=request.query_params.get("remote", ""), path=request.query_params.get("path", ""))

    def refuse(problem: ListingProblem) -> JSONResponse:
        return JSONResponse({"error": problem.message}, status_code=problem.status)

    async def listing(request: Request) -> JSONResponse:
        place = place_of(request)
        match place:
            case ListingProblem():
                return refuse(place)
            case RemotePlace():
                found = await run_in_threadpool(list_remote_folder, place)
        return refuse(found) if isinstance(found, ListingProblem) else JSONResponse(found)

    async def size(request: Request) -> JSONResponse:
        place = place_of(request)
        match place:
            case ListingProblem():
                return refuse(place)
            case RemotePlace():
                found = await run_in_threadpool(measure_remote_folder, place)
        return refuse(found) if isinstance(found, ListingProblem) else JSONResponse(found)

    async def password(request: Request) -> JSONResponse:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the password as application/json."}, status_code=415)
        offer = offer_password(await request.json())
        match offer:
            case PasswordRefusal():
                return JSONResponse({"error": offer.message}, status_code=offer.status)
            case PasswordOffer():
                return JSONResponse({"path": offer.path})

    return [
        Route("/api/cloud/copy/state", state),
        Route("/api/cloud/copy/locks", locks),
        Route("/api/cloud/copy/list", listing),
        Route("/api/cloud/copy/size", size),
        Route("/api/cloud/copy/password", password, methods=["POST"]),
    ]
