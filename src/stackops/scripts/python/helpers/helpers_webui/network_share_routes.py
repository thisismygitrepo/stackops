from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.network_share_overview import ShareProblem, read_share_overview, read_terminal_starts, remove_secret, stop_share, write_secret


# What the Share pages of the Network page read and change, all under /api/network/share. They read this machine in-process: which share
# programs are installed, what is being shared right now, what a terminal can open with. They change two things: a running share can be
# stopped, and a password typed in the page is put in a private file for the command to read. Everything else the pages start runs as a task.
def network_share_routes() -> list[Route]:
    def answer(result: object) -> Response:
        match result:
            case ShareProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case _:
                return JSONResponse(result)

    def overview(_request: Request) -> Response:
        return answer(read_share_overview())

    def terminal_starts(_request: Request) -> Response:
        return answer({"starts": read_terminal_starts()})

    async def stop(request: Request) -> Response:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the share to stop as application/json."}, status_code=415)
        # The wait for the share to go must not hold up the server's other answers.
        return answer(await run_in_threadpool(stop_share, await request.json()))

    async def secret_write(request: Request) -> Response:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the password as application/json."}, status_code=415)
        return answer(write_secret(await request.json()))

    def secret_remove(request: Request) -> Response:
        return answer(remove_secret(path=request.query_params.get("path", "")))

    return [
        Route("/api/network/share", overview),
        Route("/api/network/share/terminal-starts", terminal_starts),
        Route("/api/network/share/stop", stop, methods=["POST"]),
        Route("/api/network/share/secret", secret_write, methods=["POST"]),
        Route("/api/network/share/secret", secret_remove, methods=["DELETE"]),
    ]
