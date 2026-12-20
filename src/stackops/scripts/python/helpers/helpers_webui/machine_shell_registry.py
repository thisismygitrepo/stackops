import asyncio
import os
import platform
import shutil
import threading
import time
from collections import deque
from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict
from uuid import uuid4

from stackops.scripts.python.helpers.helpers_webui.constants import (
    LAUNCH_PATH_VARIABLE,
    LAUNCH_VIRTUAL_ENV_VARIABLE,
    TERMINAL_RESTORE_SEQUENCE,
)
from stackops.scripts.python.helpers.helpers_webui.machine_shell_constants import (
    SHELL_LOGIN_FLAG_NAMES,
    SHELL_MAX_SESSIONS,
    SHELL_POSIX_FALLBACKS,
    SHELL_SCROLLBACK_BYTES,
    SHELL_SHUTDOWN_JOIN_SECONDS,
    SHELL_STOP_GRACE_SECONDS,
    SHELL_WINDOWS_CANDIDATES,
)
from stackops.scripts.python.helpers.helpers_webui.pty_process import PtyHandle, spawn_pty


@dataclass(frozen=True)
class ShellExit:
    exit_code: int
    finished_at: float


type ShellEvent = bytes | ShellExit


@dataclass
class ShellSession:
    shell_id: str
    program: str
    label: str
    working_directory: str
    started_at: float
    handle: PtyHandle
    pump_thread: threading.Thread
    scrollback: deque[bytes]
    scrollback_bytes: int
    subscribers: set[asyncio.Queue[ShellEvent]]
    stop_requested: bool
    outcome: ShellExit | None


@dataclass
class ShellRegistry:
    sessions: dict[str, ShellSession]


class ShellSummary(TypedDict):
    id: str
    program: str
    label: str
    working_directory: str
    started_at: float
    finished_at: float | None
    exit_code: int | None
    stopped: bool


@dataclass(frozen=True)
class ShellProblem:
    status: int
    message: str


def _resolve_posix_shell() -> str:
    try:
        import pwd

        entry = pwd.getpwuid(os.getuid())
        if entry.pw_shell != "" and os.access(entry.pw_shell, os.X_OK):
            return entry.pw_shell
    except (ImportError, KeyError, OSError):
        pass
    env_shell = os.environ.get("SHELL", "")
    if env_shell != "" and os.access(env_shell, os.X_OK):
        return env_shell
    for candidate in SHELL_POSIX_FALLBACKS:
        if os.access(candidate, os.X_OK):
            return candidate
    return "/bin/sh"


def resolve_login_shell() -> tuple[str, list[str]]:
    if platform.system() == "Windows":
        for candidate in SHELL_WINDOWS_CANDIDATES:
            found = shutil.which(candidate)
            if found is not None:
                stem = Path(found).stem.lower()
                argv = [found, "-NoLogo"] if stem in ("pwsh", "powershell") else [found]
                return found, argv
        return "cmd.exe", ["cmd.exe"]
    program = _resolve_posix_shell()
    name = Path(program).name.lower()
    argv = [program, "-l"] if name in SHELL_LOGIN_FLAG_NAMES else [program]
    return program, argv


def _build_shell_environment(program: str) -> dict[str, str]:
    environment = dict(os.environ)
    launch_path = environment.pop(LAUNCH_PATH_VARIABLE, None)
    if launch_path is not None and launch_path != "":
        environment["PATH"] = launch_path
    launch_virtual_env = environment.pop(LAUNCH_VIRTUAL_ENV_VARIABLE, None)
    if launch_virtual_env is not None:
        if launch_virtual_env == "":
            environment.pop("VIRTUAL_ENV", None)
        else:
            environment["VIRTUAL_ENV"] = launch_virtual_env
    for name in ("UV_RUN_RECURSION_DEPTH", "OP_PROGRAM_PATH", "TERM_PROGRAM", "TERM_PROGRAM_VERSION", "STACKOPS_NON_INTERACTIVE"):
        environment.pop(name, None)
    environment["TERM"] = "xterm-256color"
    environment["COLORTERM"] = "truecolor"
    if platform.system() != "Windows":
        environment["SHELL"] = program
    return environment


def active_shell_count(registry: ShellRegistry) -> int:
    return sum(session.outcome is None for session in registry.sessions.values())


def start_shell(registry: ShellRegistry, working_directory: str, rows: int, columns: int) -> ShellSession | ShellProblem:
    if active_shell_count(registry=registry) >= SHELL_MAX_SESSIONS:
        return ShellProblem(status=429, message=f"""At most {SHELL_MAX_SESSIONS} interactive shells can be open at once. Close one first.""")
    resolved_dir = Path(working_directory).expanduser()
    if not resolved_dir.is_dir():
        return ShellProblem(status=400, message=f"""Working folder does not exist: {working_directory}""")
    program, argv = resolve_login_shell()
    environment = _build_shell_environment(program=program)
    try:
        handle = spawn_pty(argv=argv, working_directory=str(resolved_dir), environment=environment, rows=rows, columns=columns)
    except OSError as error:
        return ShellProblem(status=500, message=f"""Could not start {Path(program).name}: {error}""")
    loop = asyncio.get_running_loop()
    shell_id = uuid4().hex[:12]

    def publish(chunk: bytes) -> None:
        loop.call_soon_threadsafe(_publish_output, session, chunk)

    def pump() -> None:
        exit_code = handle.pump(publish)
        loop.call_soon_threadsafe(_finish_shell, session, exit_code)

    session = ShellSession(
        shell_id=shell_id,
        program=program,
        label=Path(program).name,
        working_directory=str(resolved_dir),
        started_at=time.time(),
        handle=handle,
        pump_thread=threading.Thread(target=pump, name=f"""stackops-webui-shell-{shell_id}""", daemon=True),
        scrollback=deque(),
        scrollback_bytes=0,
        subscribers=set(),
        stop_requested=False,
        outcome=None,
    )
    registry.sessions[shell_id] = session
    session.pump_thread.start()
    return session


def subscribe_shell(session: ShellSession) -> tuple[bytes, asyncio.Queue[ShellEvent]]:
    queue: asyncio.Queue[ShellEvent] = asyncio.Queue()
    session.subscribers.add(queue)
    return b"".join(session.scrollback), queue


def stop_shell(session: ShellSession) -> None:
    if session.outcome is not None:
        return
    session.stop_requested = True
    session.handle.stop(False)
    asyncio.get_running_loop().call_later(SHELL_STOP_GRACE_SECONDS, _force_stop_shell, session)


def stop_all_shells(registry: ShellRegistry) -> None:
    for session in registry.sessions.values():
        stop_shell(session=session)


async def shutdown_shells(registry: ShellRegistry) -> None:
    active = [session for session in registry.sessions.values() if session.outcome is None]
    for session in active:
        session.handle.stop(True)
    for session in active:
        await asyncio.to_thread(session.pump_thread.join, SHELL_SHUTDOWN_JOIN_SECONDS)
    await asyncio.sleep(0)


def describe_shell(session: ShellSession) -> ShellSummary:
    return {
        "id": session.shell_id,
        "program": session.program,
        "label": session.label,
        "working_directory": session.working_directory,
        "started_at": session.started_at,
        "finished_at": None if session.outcome is None else session.outcome.finished_at,
        "exit_code": None if session.outcome is None else session.outcome.exit_code,
        "stopped": session.stop_requested,
    }


def _publish_output(session: ShellSession, chunk: bytes) -> None:
    session.scrollback.append(chunk)
    session.scrollback_bytes += len(chunk)
    while session.scrollback_bytes > SHELL_SCROLLBACK_BYTES:
        session.scrollback_bytes -= len(session.scrollback.popleft())
    for queue in session.subscribers:
        queue.put_nowait(chunk)


def _finish_shell(session: ShellSession, exit_code: int) -> None:
    finished_at = time.time()
    outcome = ShellExit(exit_code=exit_code, finished_at=finished_at)
    status = "exited" if exit_code == 0 else "closed" if session.stop_requested else f"""exit {exit_code}"""
    _publish_output(session=session, chunk=f"""{TERMINAL_RESTORE_SEQUENCE}\r\n\x1b[2m[shell {status}]\x1b[0m\r\n""".encode())
    session.handle.close()
    session.outcome = outcome
    for queue in session.subscribers:
        queue.put_nowait(outcome)


def _force_stop_shell(session: ShellSession) -> None:
    if session.outcome is None:
        session.handle.stop(True)
