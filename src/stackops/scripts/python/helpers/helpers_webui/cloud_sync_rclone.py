import json
import os
import platform
import re
import signal
import subprocess
from dataclasses import dataclass
from typing import Literal, cast

type SyncProblemKind = Literal["bad_request", "no_rclone", "no_default", "not_a_pair", "source_missing", "local_missing", "cloud_missing", "failed"]

ANSI_PATTERN = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")


# Why a question about a sync has no answer. `kind` lets the view say what to do about it; `message` is a sentence fit to show as it is.
@dataclass(frozen=True)
class SyncProblem:
    status: int
    kind: SyncProblemKind
    message: str


@dataclass(frozen=True)
class RcloneOutput:
    code: int
    stdout: str
    stderr: str


# The rclone process a request is waiting for, so that the request going away can stop it.
@dataclass
class RcloneJob:
    process: subprocess.Popen[str] | None
    stopped: bool


def run_rclone(job: RcloneJob, arguments: list[str], piped: str, timeout: float) -> RcloneOutput:
    if job.stopped:
        return RcloneOutput(code=-1, stdout="", stderr="")
    # Its own process group (POSIX only), so stopping it also stops what it started.
    process = subprocess.Popen(
        ["rclone", *arguments], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace", start_new_session=True
    )
    job.process = process
    # The request can go away between the check above and the start.
    if job.stopped:
        stop_rclone(job)
    try:
        stdout, stderr = process.communicate(input=piped, timeout=timeout)
    except subprocess.TimeoutExpired:
        stop_rclone(job)
        process.communicate()
        return RcloneOutput(code=-1, stdout="", stderr=f"""It was given up on after {timeout:.0f} seconds.""")
    job.process = None
    return RcloneOutput(code=process.returncode, stdout=stdout, stderr=stderr)


def stop_rclone(job: RcloneJob) -> None:
    job.stopped = True
    process = job.process
    if process is None or process.poll() is not None:
        return
    if platform.system() == "Windows":
        process.kill()
        return
    try:
        os.killpg(process.pid, signal.SIGKILL)
    except ProcessLookupError:  # It ended between the check and the signal.
        return


# The lines of rclone's log, which every call here asks for as JSON (`--use-json-log`). A line that is not JSON is left out.
def log_entries(text: str) -> list[dict[str, object]]:
    entries: list[dict[str, object]] = []
    for line in text.splitlines():
        if not line.startswith("{"):
            continue
        try:
            entry: object = json.loads(line)
        except json.JSONDecodeError:
            continue
        if isinstance(entry, dict):
            entries.append(cast(dict[str, object], entry))
    return entries


def plain_message(entry: dict[str, object]) -> str:
    message = entry.get("msg")
    return ANSI_PATTERN.sub("", message).strip() if isinstance(message, str) else ""


# What rclone said went wrong, in its own words: the first error it logged, which names the cause; the ones after it are what followed from it.
def failure_words(output: RcloneOutput) -> str:
    errors = [plain_message(entry) for entry in log_entries(output.stderr) if entry.get("level") in ("error", "critical")]
    said = [message for message in errors if message != ""] or [line.strip() for line in ANSI_PATTERN.sub("", output.stderr).splitlines() if line.strip() != ""][-1:]
    return said[0].splitlines()[0] if len(said) > 0 else f"""rclone stopped with code {output.code} and gave no reason."""
