import json
import os
import platform
import re
import signal
import subprocess
import sys
import threading
from collections import deque
from dataclasses import dataclass
from pathlib import Path
from typing import IO, Literal, TypedDict
from uuid import uuid4

from stackops.scripts.python.helpers.helpers_webui.projects_constants import (
    FINISHED_JOBS_KEPT,
    JOB_COLUMNS,
    JOB_MODULE,
    JOB_OUTPUT_LINES_KEPT,
    JOB_READ_GRACE_SECONDS,
    JOB_SECRET_MASK,
)
from stackops.scripts.python.helpers.helpers_webui.projects_job_orders import RESULT_MARKER, JobOrder
from stackops.scripts.python.helpers.helpers_webui.runs import build_run_environment

ANSI_PATTERN = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")


# A run with a typed password, on its way or over. `lines` is what it printed so far, both streams in the order they arrived; `result` is
# what it reported on its last line when it worked.
@dataclass
class Job:
    job_id: str
    kind: Literal["guard", "checkout"]
    process: subprocess.Popen[bytes]
    lines: deque[str]
    result: object
    stopped: bool
    readers: list[threading.Thread]


class JobView(TypedDict):
    id: str
    kind: Literal["guard", "checkout"]
    running: bool
    exit_code: int | None
    stopped: bool
    output: str
    result: object


# Starts the run and hands it the order on its standard input, the password in it. The password is in no argument and no environment, so no
# list of processes shows it; it is kept here only to blank it out should anything ever print it, until the run ends.
def start_job(jobs: dict[str, Job], order: JobOrder) -> Job:
    environment = {**build_run_environment(interactive=False), "NO_COLOR": "1", "PYTHONUTF8": "1", "COLUMNS": JOB_COLUMNS}
    process = subprocess.Popen(
        [sys.executable, "-m", JOB_MODULE], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=environment, cwd=str(Path.home()),
        start_new_session=True,
    )
    job = Job(job_id=uuid4().hex[:12], kind=order["job"], process=process, lines=deque(maxlen=JOB_OUTPUT_LINES_KEPT), result=None, stopped=False, readers=[])
    password = order["password"]

    def read(stream: IO[bytes]) -> None:
        for raw in stream:
            # A progress line is written over itself with carriage returns; what stands at its end is what a terminal would show.
            line = ANSI_PATTERN.sub("", raw.decode(encoding="utf-8", errors="replace").rstrip("\r\n").rpartition("\r")[2]).replace(password, JOB_SECRET_MASK)
            if line.startswith(RESULT_MARKER):
                job.result = json.loads(line.removeprefix(RESULT_MARKER))
            else:
                job.lines.append(line)

    assert process.stdin is not None and process.stdout is not None and process.stderr is not None
    for stream in (process.stdout, process.stderr):
        reader = threading.Thread(target=read, args=(stream,), name=f"""stackops-webui-projects-job-{job.job_id}""", daemon=True)
        job.readers.append(reader)
        reader.start()
    process.stdin.write(f"""{json.dumps(order)}\n""".encode(encoding="utf-8"))
    process.stdin.close()
    finished = [job_id for job_id, known in jobs.items() if known.process.poll() is not None]
    for job_id in finished[:-FINISHED_JOBS_KEPT]:
        del jobs[job_id]
    jobs[job.job_id] = job
    return job


def describe_job(job: Job) -> JobView:
    exit_code = job.process.poll()
    if exit_code is not None:
        # What it printed last is read to the end before the run is called over.
        for reader in job.readers:
            reader.join(timeout=JOB_READ_GRACE_SECONDS)
    return {
        "id": job.job_id, "kind": job.kind, "running": exit_code is None, "exit_code": exit_code, "stopped": job.stopped, "output": "\n".join(job.lines),
        "result": job.result if exit_code == 0 else None,
    }


# Stops the run and what it started (rclone, GPG, Git), which are in its process group. On Windows only the run itself can be reached.
def stop_job(job: Job) -> None:
    if job.process.poll() is not None:
        return
    job.stopped = True
    if platform.system() == "Windows":
        job.process.terminate()
        return
    try:
        os.killpg(job.process.pid, signal.SIGTERM)
    except ProcessLookupError:  # It ended between the check and the signal.
        return
