from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.software_activity_read import ActivityProblem, read_project_activity


# What the Apps page's project-activity view reads and changes beyond what its commands print. Its routes sit under /api/software/activity.
# The view lists every app in both catalogs that is on GitHub, with the date of its last commit as the catalog file has it saved. The report
# command (`devops software report`) prints a table of the same and stops at the first value it cannot read, so the view reads the files with
# the command's own helpers instead. Refreshing the dates is the other command (`devops software update-attrs`), which the page starts as a run.
def software_activity_routes() -> list[Route]:
    def read_activity(_request: Request) -> JSONResponse:
        result = read_project_activity()
        match result:
            case ActivityProblem():
                return JSONResponse({"error": result.message}, status_code=500)
            case _:
                return JSONResponse(result)

    return [Route("/api/software/activity", read_activity)]
