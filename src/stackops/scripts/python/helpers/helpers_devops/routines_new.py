import json
import os
import re
import shlex
import shutil
import socket
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, TypeAlias

from stackops.scripts.python.helpers.helpers_devops.routines_constants import (
    DAGU_PROGRAM,
    DAGU_QUIET_ENVIRONMENT,
    MACHINE_NAME_PATTERN,
    ROUTINE_TIMEOUT_SECONDS,
    SETUP_COMMAND,
    WORKFLOW_NAME_PATTERN,
    WORKFLOW_SUFFIXES,
    RoutineKind,
)
from stackops.scripts.python.helpers.helpers_devops.routines_standing import workflow_folders

RoutineFailureReason: TypeAlias = Literal["bad_name", "no_dagu", "no_folder", "already_there", "bad_machine_name", "unsupported_script", "rejected"]


# `machine` is the machine the starter keeps the routine to, or None when it runs wherever its file is read.
@dataclass(frozen=True)
class RoutineWritten:
    path: Path
    command: str
    schedule: str | None
    machine: str | None


@dataclass(frozen=True)
class RoutineFailure:
    reason: RoutineFailureReason
    message: str


# `target` is the name of a saved prompt or of a layout, or the path of a script. A script is run by its own program and not through
# `devops scripts run`, which hands a shell script over to the shell it was called from and so needs one.
# The starter is checked by Dagu itself before it is kept: a file Dagu does not take is removed again and its objection passed on.
def write_routine(name: str, kind: RoutineKind, target: str, schedule: str | None, any_machine: bool) -> RoutineWritten | RoutineFailure:
    if re.fullmatch(WORKFLOW_NAME_PATTERN, name) is None:
        return RoutineFailure(reason="bad_name", message=f"""{name!r} cannot name a routine: Dagu takes letters, digits, dashes, dots and underscores, 40 at most.""")
    dagu = shutil.which(DAGU_PROGRAM)
    if dagu is None:
        return RoutineFailure(reason="no_dagu", message=f"""Dagu is not installed. Run `{SETUP_COMMAND}` first.""")
    workflow_folder, _dotfiles_folder = workflow_folders()
    if not workflow_folder.is_dir():
        return RoutineFailure(reason="no_folder", message=f"""The workflow folder {workflow_folder} is not there. Run `{SETUP_COMMAND}` first.""")
    taken = [workflow_folder.joinpath(f"""{name}{suffix}""") for suffix in sorted(WORKFLOW_SUFFIXES) if workflow_folder.joinpath(f"""{name}{suffix}""").exists()]
    if taken:
        return RoutineFailure(reason="already_there", message=f"""A routine called {name} is already there: {taken[0]}""")
    machine = None if any_machine else socket.gethostname().partition(".")[0]
    if machine is not None and re.fullmatch(MACHINE_NAME_PATTERN, machine) is None:
        return RoutineFailure(
            reason="bad_machine_name",
            message=f"""This machine's name, {machine!r}, cannot go into a guard as it is. Pass --any-machine and write your own `preconditions:` in the file.""",
        )
    match kind:
        case "prompt":
            words, described = ["agents", "run-prompt", "--non-interactive", "--context-name", target], f"""Run the saved prompt {target}"""
        case "script":
            match Path(target).suffix:
                case ".py":
                    words = ["uv", "run", "--no-project", target]
                case ".sh":
                    words = ["bash", target]
                case ".ps1":
                    words = ["pwsh", "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", target]
                case _:
                    return RoutineFailure(reason="unsupported_script", message=f"""{Path(target).name} cannot be run by a routine: a script is a .py, a .sh or a .ps1 file.""")
            described = f"""Run the script {Path(target).name}"""
        case "layout":
            words, described = ["terminal", "run", "--source", "user", "--choose-layouts", target], f"""Launch the terminal layout {target}"""
    command = shlex.join(words)
    lines = [
        "# A routine: a workflow that Dagu runs. StackOps wrote this starter and does nothing more with it, so change it freely.",
        f"""# Check it with `dagu validate {name}`, try it with `dagu start {name}`. Every field: `dagu schema dag`, https://docs.dagu.sh""",
        f"""description: {json.dumps(described, ensure_ascii=False)}""",
        f"""labels: [stackops, {kind}]""",
        "",
        '# When it runs: a cron expression, or a word such as "@daily" or "@every 2h". Without a schedule it only runs when started by hand.',
        f"""schedule: {json.dumps(schedule, ensure_ascii=False)}""" if schedule is not None else '# schedule: "30 7 * * 1-5"',
        "",
    ]
    if machine is not None:
        lines += [
            "# Only on this machine. Every machine that shares this folder through the dotfiles and runs Dagu reads this file; on the",
            '# others a run ends as "aborted". Remove these lines to run it on all of them.',
            "preconditions:",
            '  - eval: "`hostname`"',
            f"""    expected: {json.dumps(f"re:^{machine}(\\..*)?$")}""",
            "",
        ]
    lines += [
        f"""# Stopped after {ROUTINE_TIMEOUT_SECONDS // 60} minutes, and not tried again after a failure: the next run is the next scheduled one.""",
        f"""timeout_sec: {ROUTINE_TIMEOUT_SECONDS}""",
        "retry_policy:",
        "  limit: 0",
        "",
    ]
    if kind == "layout":
        lines.append("# The command ends once the layout's sessions are up, so a run shows as finished while they keep working.")
    lines += ["steps:", "  - id: run", f"""    run: {json.dumps(command, ensure_ascii=False)}""", ""]
    path = workflow_folder.joinpath(f"""{name}.yaml""")
    path.write_text("\n".join(lines), encoding="utf-8")
    checked = subprocess.run([dagu, "validate", str(path)], capture_output=True, text=True, check=False, env={**os.environ, **DAGU_QUIET_ENVIRONMENT})
    if checked.returncode != 0:
        path.unlink()
        objection = " ".join(" ".join(line for line in (checked.stderr + checked.stdout).splitlines() if not line.startswith("time=")).split())
        return RoutineFailure(reason="rejected", message=f"""Dagu did not take the starter for {name}, so it was not kept. {objection}""")
    return RoutineWritten(path=path, command=command, schedule=schedule, machine=machine)
