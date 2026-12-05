import asyncio
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.constants import STOP_GRACE_SECONDS
from stackops.scripts.python.helpers.helpers_webui.server_restart_check import RestartProblem, check_code_on_disk
from stackops.scripts.python.helpers.helpers_webui.server_restart_code import CodeState, read_code_state
from stackops.scripts.python.helpers.helpers_webui.server_restart_constants import CHANGED_NAMES_SHOWN, CODE_SCAN_KEPT_SECONDS, TASK_STOP_POLL_SECONDS, TASK_WAIT_POLL_SECONDS
from stackops.scripts.python.helpers.helpers_webui.server_restart_launch import ServerLaunch

# `checking`: the code on disk is being loaded in a process of its own. `waiting`: it loads, and the restart waits for the running tasks.
# `restarting`: the server is on its way out and the next one takes over the same address.
type RestartPhase = Literal["idle", "checking", "waiting", "restarting"]
# What happens to tasks that are running: `now` stops them, `after_tasks` restarts once they have ended.
type RestartWhen = Literal["now", "after_tasks"]


# What `run_server` knows when it starts. `launch` is None for a server that `stackops webui` did not start: nothing can start that one again.
# `exit_for_restart` stops the server, after which `run_server` exits with the code that makes `stackops webui` start the next one.
@dataclass(frozen=True)
class ServerStart:
    launch: ServerLaunch | None
    started_at: float
    code: CodeState
    exit_for_restart: Callable[[], None]


@dataclass(frozen=True)
class CodeScan:
    read_at: float
    code: CodeState


# The restart's state, one per server (`create_app` makes it and the routes find it on the app). The three callables reach what `create_app`
# holds: the tasks, and the web UIs this server opened on other machines, which end with it.
@dataclass
class RestartControl:
    start: ServerStart
    count_running_tasks: Callable[[], int]
    stop_running_tasks: Callable[[], None]
    count_open_machines: Callable[[], int]
    phase: RestartPhase
    problem: RestartProblem | None
    flow: asyncio.Task[None] | None
    scan: CodeScan | None


class RestartStatus(TypedDict):
    available: bool
    stale: bool
    started_at: float
    started_version: str
    disk_version: str
    changed: int
    changed_names: list[str]
    running_tasks: int
    open_machines: int
    phase: RestartPhase
    problem: str
    problem_detail: str


# Runs off the event loop: it looks at every Python file of the package, unless a look from the last few seconds is at hand.
def describe_restart(control: RestartControl) -> RestartStatus:
    now = time.time()
    if control.scan is None or now - control.scan.read_at > CODE_SCAN_KEPT_SECONDS:
        control.scan = CodeScan(read_at=now, code=read_code_state())
    started, on_disk = control.start.code, control.scan.code
    changed = sorted(path for path in started.files.keys() | on_disk.files.keys() if started.files.get(path) != on_disk.files.get(path))
    return {
        "available": control.start.launch is not None,
        "stale": len(changed) > 0 or on_disk.version != started.version,
        "started_at": control.start.started_at,
        "started_version": started.version,
        "disk_version": on_disk.version,
        "changed": len(changed),
        "changed_names": changed[:CHANGED_NAMES_SHOWN],
        "running_tasks": control.count_running_tasks(),
        "open_machines": control.count_open_machines(),
        "phase": control.phase,
        "problem": "" if control.problem is None else control.problem.message,
        "problem_detail": "" if control.problem is None else control.problem.detail,
    }


# Starts a restart, or changes how one that waits for tasks goes on. Runs on the event loop.
def begin_restart(control: RestartControl, launch: ServerLaunch, when: RestartWhen) -> None:
    if control.phase in ("checking", "restarting"):
        return
    if control.flow is not None:
        control.flow.cancel()
    control.problem = None
    control.phase = "checking"
    control.flow = asyncio.get_running_loop().create_task(_restart(control=control, launch=launch, when=when))


def cancel_restart(control: RestartControl) -> None:
    if control.phase == "waiting" and control.flow is not None:
        control.flow.cancel()
        control.phase = "idle"


async def _restart(control: RestartControl, launch: ServerLaunch, when: RestartWhen) -> None:
    while True:
        control.phase = "checking"
        problem = await asyncio.to_thread(check_code_on_disk, launch)
        if problem is not None:
            control.problem = problem
            control.phase = "idle"
            return
        if when == "now" or control.count_running_tasks() == 0:
            break
        control.phase = "waiting"
        while control.count_running_tasks() > 0:
            await asyncio.sleep(TASK_WAIT_POLL_SECONDS)
        # The tasks may have run for hours and the code may have changed again, so it is loaded once more before the server lets go.
    control.phase = "restarting"
    if control.count_running_tasks() > 0:
        # Asked to end first, the way the Stop button does it. What is still running when the server shuts down is killed there.
        control.stop_running_tasks()
        give_up_at = time.monotonic() + STOP_GRACE_SECONDS
        while control.count_running_tasks() > 0 and time.monotonic() < give_up_at:
            await asyncio.sleep(TASK_STOP_POLL_SECONDS)
    control.start.exit_for_restart()
