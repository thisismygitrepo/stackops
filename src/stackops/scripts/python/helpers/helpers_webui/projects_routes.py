from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.projects_guard_state import GuardProblem, look_for_copy, read_guard_state, read_guard_target
from stackops.scripts.python.helpers.helpers_webui.projects_job_orders import JobRefusal, parse_job_order
from stackops.scripts.python.helpers.helpers_webui.projects_jobs import Job, describe_job, start_job, stop_job
from stackops.scripts.python.helpers.helpers_webui.projects_versions_compare import VersionProblem, compare_version, preview_checkout
from stackops.scripts.python.helpers.helpers_webui.projects_versions_read import read_version_dates, read_versions


# What the Projects page's version and guard views read and change beyond what their commands print. Its routes sit under /api/projects.
# The reads are made in-process with the helpers the commands use: the saved versions of a workspace, a version beside the repositories
# now, the dry run of going back, and what the guard command would make of a folder. None of them changes anything. The one thing started
# here is a run that takes a typed password (`projects_jobs.py`); every other run is the CLI command as a task.
def projects_routes() -> list[Route]:
    jobs: dict[str, Job] = {}

    def answer(result: object) -> Response:
        match result:
            case VersionProblem() | GuardProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case _:
                return JSONResponse(result)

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

    async def job_start(request: Request) -> Response:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the run as application/json."}, status_code=415)
        order = parse_job_order(await request.json())
        match order:
            case JobRefusal():
                return JSONResponse({"error": order.message}, status_code=400)
            case _:
                return JSONResponse(describe_job(start_job(jobs, order=order)), status_code=201)

    def job_read(request: Request) -> Response:
        job = jobs.get(request.path_params["job_id"])
        return JSONResponse({"error": "That run is not known to this server any more."}, status_code=404) if job is None else JSONResponse(describe_job(job))

    def job_stop(request: Request) -> Response:
        job = jobs.get(request.path_params["job_id"])
        if job is None:
            return JSONResponse({"error": "That run is not known to this server any more."}, status_code=404)
        stop_job(job)
        return JSONResponse(describe_job(job))

    return [
        Route("/api/projects/versions", versions),
        Route("/api/projects/versions/dates", version_dates),
        Route("/api/projects/versions/compare", version_compare),
        Route("/api/projects/versions/preview", version_preview),
        Route("/api/projects/guard", guard_state),
        Route("/api/projects/guard/repository", guard_target),
        Route("/api/projects/guard/copy", guard_copy),
        Route("/api/projects/jobs", job_start, methods=["POST"]),
        Route("/api/projects/jobs/{job_id}", job_read),
        Route("/api/projects/jobs/{job_id}/stop", job_stop, methods=["POST"]),
    ]
