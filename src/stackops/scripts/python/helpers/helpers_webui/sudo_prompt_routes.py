from typing import TypedDict, cast

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.machine_autostart_constants import OWN_COMPUTER_ADDRESSES, PASSWORD_LIMIT
from stackops.scripts.python.helpers.helpers_webui.runs import Run, RunRegistry
from stackops.scripts.python.helpers.helpers_webui.sudo_prompt_constants import SUDO_INTERRUPT_KEY

NO_LONGER_ASKING = "The task is no longer waiting for the password, so nothing was typed."


class SudoPrompt(TypedDict):
    asking: bool
    ask: int
    refused: bool
    whose: str
    here: bool


def _find_run(request: Request) -> Run | None:
    return cast(RunRegistry, request.app.state.run_registry).runs.get(request.path_params["run_id"])


# What a task that asks for an administrator password needs from the page. Its routes sit under /api/sudo-prompt. A task started here
# gives its sudo a prompt of its own, and the watcher (`sudo_prompt_watch.py`) reads off the task's output when sudo asks. The page is
# nudged through that output, reads here how the question stands, and asks in a box. The answer is typed into the task's terminal, as a
# person would type it there: it is never part of a command line or an environment, and nothing here keeps or prints it. As with the
# Startup programs page, a password is taken only from a page that is open on this computer or reaches it through the machine switcher.
# It is typed only while the terminal hides typing, so it never shows in the task's output. Backing out types Ctrl+C: an empty answer
# would count as a wrong password. On Windows no task has a watcher, so nothing is ever asking.
def sudo_prompt_routes() -> list[Route]:
    def read(request: Request) -> JSONResponse:
        run = _find_run(request)
        if run is None:
            return JSONResponse({"error": "Unknown run."}, status_code=404)
        here = request.client is not None and request.client.host in OWN_COMPUTER_ADDRESSES
        watch = run.sudo
        if watch is None or not watch.asking or run.outcome is not None:
            return JSONResponse(SudoPrompt(asking=False, ask=0 if watch is None else watch.ask, refused=False, whose="", here=here))
        return JSONResponse(SudoPrompt(asking=True, ask=watch.ask, refused=watch.refused, whose=watch.whose, here=here))

    # `ask` is the number of the question the box was opened for, so a box left open cannot answer a later one.
    async def answer(request: Request) -> Response:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the answer as application/json."}, status_code=415)
        body = await request.json()
        fields = cast(dict[str, object], body) if isinstance(body, dict) else {}
        password, ask = fields.get("password"), fields.get("ask")
        # A terminal acts on control keys, so none may ride in with the password.
        if not isinstance(password, str) or not 0 < len(password) <= PASSWORD_LIMIT or any(ord(mark) < 32 or ord(mark) == 127 for mark in password):
            return JSONResponse({"error": "Send the administrator password as one line of text."}, status_code=400)
        if request.client is None or request.client.host not in OWN_COMPUTER_ADDRESSES:
            return JSONResponse(
                {"error": "An administrator password is only taken from a page that is open on this computer, or that reaches it through the machine switcher."},
                status_code=403,
            )
        run = _find_run(request)
        if run is None:
            return JSONResponse({"error": "Unknown run."}, status_code=404)
        watch = run.sudo
        if watch is None or not watch.asking or run.outcome is not None or watch.ask != ask:
            return JSONResponse({"error": NO_LONGER_ASKING}, status_code=409)
        typing = run.handle.typing()
        if not typing.hidden:
            # sudo gave up by itself, as it does after waiting long enough, and typing shows again.
            watch.asking, watch.after_answer = False, None
            return JSONResponse({"error": NO_LONGER_ASKING}, status_code=409)
        # First the key that throws away anything half typed in the terminal, so the two ways of answering do not run together.
        run.handle.write(typing.line_kill + password.encode() + b"\n")
        return Response(status_code=204)

    async def cancel(request: Request) -> Response:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the question's number as application/json."}, status_code=415)
        body = await request.json()
        run = _find_run(request)
        if run is None:
            return JSONResponse({"error": "Unknown run."}, status_code=404)
        watch = run.sudo
        if watch is not None and watch.asking and run.outcome is None and isinstance(body, dict) and watch.ask == cast(dict[str, object], body).get("ask"):
            run.handle.write(SUDO_INTERRUPT_KEY)
        return Response(status_code=204)

    return [
        Route("/api/sudo-prompt/{run_id}", read),
        Route("/api/sudo-prompt/{run_id}/answer", answer, methods=["POST"]),
        Route("/api/sudo-prompt/{run_id}/cancel", cancel, methods=["POST"]),
    ]
