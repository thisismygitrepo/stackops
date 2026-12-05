import asyncio
import os
import platform
import shlex
import threading
import time
from collections import deque
from dataclasses import dataclass, replace
from typing import TypedDict
from uuid import uuid4

from stackops.scripts.python.helpers.helpers_webui.constants import (
    FINISHED_RUNS_KEPT,
    LAUNCH_PATH_VARIABLE,
    LAUNCH_VIRTUAL_ENV_VARIABLE,
    SCROLLBACK_LIMIT_BYTES,
    SHUTDOWN_JOIN_SECONDS,
    STOP_GRACE_SECONDS,
    TERMINAL_RESTORE_SEQUENCE,
)
from stackops.scripts.python.helpers.helpers_webui.pty_process import PtyHandle, spawn_pty
from stackops.scripts.python.helpers.helpers_webui.sudo_prompt_constants import SUDO_NUDGE, SUDO_PROMPT_VARIABLE
from stackops.scripts.python.helpers.helpers_webui.sudo_prompt_watch import SudoWatch, new_sudo_watch, watch_input, watch_output
from stackops.utils.default_editor import resolve_editor
from stackops.utils.source_of_truth import HTML_REPORTS_ROOT, LIBRARY_ROOT

POSIX_SHELL_WRAPPER = LIBRARY_ROOT.joinpath("scripts", "linux", "wrap_stackops")


@dataclass(frozen=True)
class RunExit:
    exit_code: int
    finished_at: float
    reports: tuple[str, ...]


type RunEvent = bytes | RunExit


@dataclass
class Run:
    run_id: str
    command_line: str
    arguments: tuple[str, ...]
    working_directory: str
    interactive: bool
    started_at: float
    # The editor an edit command opens when `--editor` names none, as the StackOps defaults had it when the run started. Empty when the
    # defaults file fails its check; the command then stops before any editor opens.
    default_editor: str
    handle: PtyHandle
    # Whether the run's sudo is asking for a password, for the page to ask in a box. None on Windows, where no run is watched.
    sudo: SudoWatch | None
    pump_thread: threading.Thread
    scrollback: deque[bytes]
    scrollback_bytes: int
    subscribers: set[asyncio.Queue[RunEvent]]
    stop_requested: bool
    outcome: RunExit | None


@dataclass
class RunRegistry:
    stackops_executable: str
    runs: dict[str, Run]


class RunSummary(TypedDict):
    id: str
    command_line: str
    arguments: list[str]
    working_directory: str
    interactive: bool
    started_at: float
    default_editor: str
    finished_at: float | None
    exit_code: int | None
    stopped: bool
    reports: list[str]


def build_run_environment(interactive: bool) -> dict[str, str]:
    environment = dict(os.environ)
    environment["PATH"] = environment.pop(LAUNCH_PATH_VARIABLE)
    launch_virtual_env = environment.pop(LAUNCH_VIRTUAL_ENV_VARIABLE)
    if launch_virtual_env == "":
        environment.pop("VIRTUAL_ENV", None)
    else:
        environment["VIRTUAL_ENV"] = launch_virtual_env
    # A run talks to the browser terminal, so whether it may prompt is decided per run, not by how the server itself was launched.
    for name in (
        "UV_RUN_RECURSION_DEPTH", "OP_PROGRAM_PATH", "TERM_PROGRAM", "TERM_PROGRAM_VERSION", "STACKOPS_NON_INTERACTIVE", "GIT_TERMINAL_PROMPT", "GCM_INTERACTIVE",
    ):
        environment.pop(name, None)
    environment["TERM"] = "xterm-256color"
    environment["COLORTERM"] = "truecolor"
    if not interactive:
        environment["STACKOPS_NON_INTERACTIVE"] = "1"
    return environment


def start_run(registry: RunRegistry, arguments: tuple[str, ...], working_directory: str, rows: int, columns: int, interactive: bool) -> Run:
    loop = asyncio.get_running_loop()
    environment = build_run_environment(interactive=interactive)
    # The run's sudo is given a prompt made for this run, so its question is told from any other and the page can ask for the password
    # in a box (`sudo_prompt_watch.py`). Not on Windows, where elevation is not sudo's.
    sudo = None if platform.system() == "Windows" else new_sudo_watch()
    if sudo is not None:
        environment[SUDO_PROMPT_VARIABLE] = sudo.prompt
    started_at = time.time()
    # Some commands finish by leaving a script for the shell wrapper to run once they exit (attach, end session, shell scripts), so a run goes
    # through that wrapper as it does in a terminal. Design choice: not on Windows, where the PowerShell wrapper does not pass the exit code back
    # and every run would report success; those commands still fail there.
    command = [registry.stackops_executable, *arguments]
    argv = command if platform.system() == "Windows" else ["bash", str(POSIX_SHELL_WRAPPER), *command]
    terminal = spawn_pty(argv=argv, working_directory=working_directory, environment=environment, rows=rows, columns=columns)

    # Everything typed into the run passes here, from a person in the terminal or from the page for them, so the watcher hears of an
    # answer either way and the pages are told that the question is over.
    def write(data: bytes) -> None:
        terminal.write(data)
        if sudo is not None and watch_input(sudo, data):
            _publish_output(run, SUDO_NUDGE)

    handle = replace(terminal, write=write)
    run_id = uuid4().hex[:12]
    try:
        default_editor: str = resolve_editor(editor=None)
    except (OSError, ValueError):
        default_editor = ""

    # On the event loop, which is where the watcher's state is read and changed.
    def show(chunk: bytes) -> None:
        _publish_output(run, chunk if sudo is None else watch_output(sudo, chunk, terminal.typing))

    def publish(chunk: bytes) -> None:
        loop.call_soon_threadsafe(show, chunk)

    def pump() -> None:
        exit_code = handle.pump(publish)
        loop.call_soon_threadsafe(_finish_run, run, exit_code)

    run = Run(
        run_id=run_id,
        command_line=shlex.join(["stackops", *arguments]),
        arguments=arguments,
        working_directory=working_directory,
        interactive=interactive,
        started_at=started_at,
        default_editor=default_editor,
        handle=handle,
        sudo=sudo,
        pump_thread=threading.Thread(target=pump, name=f"""stackops-webui-run-{run_id}""", daemon=True),
        scrollback=deque(),
        scrollback_bytes=0,
        subscribers=set(),
        stop_requested=False,
        outcome=None,
    )
    _publish_output(run, f"""\x1b[2m$ {run.command_line}\x1b[0m\r\n""".encode())
    finished_run_ids = [finished_id for finished_id, finished_run in registry.runs.items() if finished_run.outcome is not None]
    for finished_id in finished_run_ids[:-FINISHED_RUNS_KEPT]:
        del registry.runs[finished_id]
    registry.runs[run_id] = run
    run.pump_thread.start()
    return run


def subscribe(run: Run) -> tuple[bytes, asyncio.Queue[RunEvent]]:
    queue: asyncio.Queue[RunEvent] = asyncio.Queue()
    run.subscribers.add(queue)
    return b"".join(run.scrollback), queue


def stop_run(run: Run) -> None:
    if run.outcome is not None:
        return
    run.stop_requested = True
    run.handle.stop(False)
    asyncio.get_running_loop().call_later(STOP_GRACE_SECONDS, _force_stop, run)


async def shutdown_runs(registry: RunRegistry) -> None:
    active_runs = [run for run in registry.runs.values() if run.outcome is None]
    for run in active_runs:
        run.handle.stop(True)
    for run in active_runs:
        await asyncio.to_thread(run.pump_thread.join, SHUTDOWN_JOIN_SECONDS)
    await asyncio.sleep(0)


def describe_run(run: Run) -> RunSummary:
    return {
        "id": run.run_id,
        "command_line": run.command_line,
        "arguments": list(run.arguments),
        "working_directory": run.working_directory,
        "interactive": run.interactive,
        "started_at": run.started_at,
        "default_editor": run.default_editor,
        "finished_at": None if run.outcome is None else run.outcome.finished_at,
        "exit_code": None if run.outcome is None else run.outcome.exit_code,
        "stopped": run.stop_requested,
        "reports": [] if run.outcome is None else list(run.outcome.reports),
    }


def _publish_output(run: Run, chunk: bytes) -> None:
    run.scrollback.append(chunk)
    run.scrollback_bytes += len(chunk)
    while run.scrollback_bytes > SCROLLBACK_LIMIT_BYTES:
        run.scrollback_bytes -= len(run.scrollback.popleft())
    for queue in run.subscribers:
        queue.put_nowait(chunk)


def _finish_run(run: Run, exit_code: int) -> None:
    finished_at = time.time()
    # Not exact by design: a run is credited with every report written while it was going, also one that another run wrote at that time.
    # A command does not say which file it wrote, and guessing an owner could leave a report's own build without it.
    report_times = [(path.stat().st_mtime, path.name) for path in HTML_REPORTS_ROOT.glob("*.html")]
    outcome = RunExit(exit_code=exit_code, finished_at=finished_at, reports=tuple(name for modified_at, name in sorted(report_times, reverse=True) if modified_at >= run.started_at))
    status = "done" if exit_code == 0 else "stopped" if run.stop_requested else f"""exit {exit_code}"""
    _publish_output(run, f"""{TERMINAL_RESTORE_SEQUENCE}\r\n\x1b[2m[{status} · {finished_at - run.started_at:.1f}s]\x1b[0m\r\n""".encode())
    run.handle.close()
    run.outcome = outcome
    for queue in run.subscribers:
        queue.put_nowait(outcome)


def _force_stop(run: Run) -> None:
    if run.outcome is None:
        run.handle.stop(True)
