import re
from pathlib import Path
from typing import cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.cloud_transfer_constants import TRANSFER_CONNECT_SECONDS, TRANSFER_MACHINE_PATTERN
from stackops.scripts.python.helpers.helpers_webui.cloud_transfer_hosts import read_transfer_machines
from stackops.scripts.python.helpers.helpers_webui.cloud_transfer_remote import check_machine, look_at_place
from stackops.scripts.python.helpers.helpers_webui.other_machines_links import LinkProblem, find_ssh
from stackops.scripts.python.helpers.helpers_webui.other_machines_prepare import prepare_machine
from stackops.utils.source_of_truth import read_stackops_config_string


# What "Move files between machines" (`cloud transfer`) reads before a transfer starts: the machines this one knows, whether the picked one
# answers and has what the command needs there, and what a folder on it holds. The transfer itself is a task the page starts. A look at
# another machine is a POST although it changes nothing: it signs in there with the person's keys, which a link from elsewhere must not set off.
def cloud_transfer_routes() -> list[Route]:
    def machines(_request: Request) -> JSONResponse:
        try:
            cloud = read_stackops_config_string("default_rclone_config").strip()
        except (FileNotFoundError, KeyError, ValueError):
            cloud = ""
        return JSONResponse(
            {
                "machines": read_transfer_machines(), "settings_file": str(Path.home().joinpath(".ssh", "config")), "ssh": not isinstance(find_ssh(), LinkProblem),
                "cloud": cloud, "connect_seconds": TRANSFER_CONNECT_SECONDS,
            }
        )

    # The body of a request that names a machine, or the answer that says what is wrong with it.
    async def read_body(request: Request) -> dict[str, object] | JSONResponse:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the request as application/json."}, status_code=415)
        body: object = await request.json()
        machine = cast(dict[str, object], body).get("machine") if isinstance(body, dict) else None
        if not isinstance(machine, str) or re.fullmatch(TRANSFER_MACHINE_PATTERN, machine) is None:
            return JSONResponse({"error": "`machine` must be a name from the SSH settings, or user@address."}, status_code=400)
        return cast(dict[str, object], body)

    async def check(request: Request) -> JSONResponse:
        body = await read_body(request)
        if isinstance(body, JSONResponse):
            return body
        return JSONResponse(await run_in_threadpool(check_machine, machine=str(body["machine"])))

    async def look(request: Request) -> JSONResponse:
        body = await read_body(request)
        if isinstance(body, JSONResponse):
            return body
        path = body.get("path")
        if not isinstance(path, str) or "\n" in path or "\x00" in path:
            return JSONResponse({"error": "`path` must be one line of text."}, status_code=400)
        return JSONResponse(await run_in_threadpool(look_at_place, machine=str(body["machine"]), path=path))

    # Installs StackOps on the other machine the way the machine switcher does, then looks at the machine again.
    async def install(request: Request) -> JSONResponse:
        body = await read_body(request)
        if isinstance(body, JSONResponse):
            return body
        problem = await prepare_machine(name=str(body["machine"]), step="install")
        if problem is not None:
            return JSONResponse({"error": problem.message}, status_code=502)
        return JSONResponse(await run_in_threadpool(check_machine, machine=str(body["machine"])))

    return [
        Route("/api/cloud/transfer/machines", machines, methods=["GET"]),
        Route("/api/cloud/transfer/check", check, methods=["POST"]),
        Route("/api/cloud/transfer/look", look, methods=["POST"]),
        Route("/api/cloud/transfer/install", install, methods=["POST"]),
    ]
