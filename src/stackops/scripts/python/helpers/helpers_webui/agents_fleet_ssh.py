import asyncio
import os
import platform
import shutil
import signal
import subprocess
from dataclasses import dataclass
from typing import Literal

from stackops.scripts.python.helpers.helpers_webui.agents_fleet_constants import (
    FLEET_PROGRAM,
    FLEET_REMOTE_PATH,
    FLEET_SSH_OPTIONS,
)
from stackops.scripts.python.helpers.helpers_webui.runs import build_run_environment

# How the words are handed to the other machine: as they are, or through `sh` with the install folders on the PATH (`agents_fleet_constants.py`).
type CommandForm = Literal["plain", "posix"]


@dataclass(frozen=True, slots=True)
class Ssh:
    program: str
    environment: dict[str, str]


@dataclass(frozen=True, slots=True)
class Ran:
    exit_code: int
    stdout: str
    stderr: str


@dataclass(frozen=True, slots=True)
class TimedOut:
    seconds: float


# The `ssh` program and the environment it runs in, the same as a task started from the page gets. None on a machine without one.
def find_ssh() -> Ssh | None:
    environment = build_run_environment(interactive=False)
    program = shutil.which("ssh", path=environment["PATH"])
    return None if program is None else Ssh(program=program, environment=environment)


def build_command(ssh: Ssh, name: str, words: tuple[str, ...], form: CommandForm) -> list[str]:
    options = [part for option in FLEET_SSH_OPTIONS for part in ("-o", option)]
    match form:
        case "plain":
            there = [FLEET_PROGRAM, *words]
        case "posix":
            there = [f"""sh -c 'PATH="{FLEET_REMOTE_PATH}" exec {" ".join([FLEET_PROGRAM, *words])}'"""]
    return [ssh.program, "-T", *options, "--", name, *there]


# Runs the words on the other machine and waits for the end. SSH and what it started here (a proxy command) are in a process group of their
# own, so that they end together when the time is up or the server stops while it waits.
async def run_there(ssh: Ssh, name: str, words: tuple[str, ...], form: CommandForm, seconds: float) -> Ran | TimedOut:
    process = subprocess.Popen(
        build_command(ssh=ssh, name=name, words=words, form=form), env=ssh.environment, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        start_new_session=True,
    )

    def stop() -> None:
        if platform.system() == "Windows":
            process.kill()
            return
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:  # It ended between the check and the signal.
            return

    def finish() -> Ran | TimedOut:
        try:
            stdout, stderr = process.communicate(timeout=seconds)
        except subprocess.TimeoutExpired:
            stop()
            process.communicate()
            return TimedOut(seconds=seconds)
        return Ran(exit_code=process.returncode, stdout=stdout.decode(encoding="utf-8", errors="replace"), stderr=stderr.decode(encoding="utf-8", errors="replace"))

    finishing = asyncio.create_task(asyncio.to_thread(finish))
    try:
        return await asyncio.shield(finishing)
    except asyncio.CancelledError:  # A stopping server cancels the request; the thread must not go on waiting for SSH.
        stop()
        raise
