import json
import subprocess
from dataclasses import dataclass

from stackops.scripts.python.helpers.helpers_webui.runs import build_run_environment
from stackops.scripts.python.helpers.helpers_webui.server_restart_constants import CODE_CHECK_LINES_SHOWN, CODE_CHECK_SECONDS, PORT_TAKEN_WORDS, SERVER_LAUNCH_VARIABLE
from stackops.scripts.python.helpers.helpers_webui.server_restart_launch import ServerLaunch


# Why a restart did not happen: what went wrong in one sentence, and what the failing step printed.
@dataclass(frozen=True)
class RestartProblem:
    message: str
    detail: str


# Does the code on disk start a server? Asked before the running one lets go, by running the command line that started it once more, all the
# way through `stackops webui`, `uv run` and the server's own start, in a mode that loads everything and then exits instead of listening
# (`run_server`). It is the path the restart itself takes, so what would stop the new server stops this first: a syntax error in a route
# module, a missing import, a package uv cannot get.
# The port this server holds and `--no-browser` go at the end of that command line, where they win over what was typed. Code that knows the
# check never looks at them. A StackOps from before servers restarted from the page does not know it and starts a whole server: it then
# finds the port taken and stops at once, instead of serving on a free port with nobody to stop it.
def check_code_on_disk(launch: ServerLaunch) -> RestartProblem | None:
    check: ServerLaunch = {**launch, "mode": "check", "token": "", "listener_fd": None}
    environment = {**build_run_environment(interactive=False), SERVER_LAUNCH_VARIABLE: json.dumps(check)}
    command = [launch["executable"], *launch["arguments"], "--port", str(launch["port"]), "--no-browser"]
    try:
        finished = subprocess.run(command, env=environment, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=CODE_CHECK_SECONDS, check=False)
    except subprocess.TimeoutExpired:
        return RestartProblem(message=f"""Loading the code on disk did not finish within {CODE_CHECK_SECONDS:.0f} seconds, so the server was not restarted. It keeps running as it is.""", detail="")
    except OSError as error:
        return RestartProblem(message=f"""`{launch["executable"]}` could not be run to load the code on disk, so the server was not restarted. It keeps running as it is.""", detail=str(error))
    if finished.returncode == 0:
        return None
    lines = finished.stdout.decode(encoding="utf-8", errors="replace").rstrip().splitlines()
    if any(PORT_TAKEN_WORDS in line for line in lines):
        return RestartProblem(
            message="""The StackOps installed now is from before servers could be restarted from the page: instead of taking over from this server it tried to start one of its own. This server keeps running as it is. To run the installed version, stop this server with Ctrl+C in its terminal and start `stackops webui` again.""",
            detail="\n".join(lines[-CODE_CHECK_LINES_SHOWN:]),
        )
    return RestartProblem(
        message=f"""The code on disk does not load (exit code {finished.returncode}), so the server was not restarted. It keeps running as it is.""",
        detail="\n".join(lines[-CODE_CHECK_LINES_SHOWN:]),
    )
