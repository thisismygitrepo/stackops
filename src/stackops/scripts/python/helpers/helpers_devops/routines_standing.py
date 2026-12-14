import shutil
import subprocess
from pathlib import Path
from typing import TypedDict, cast

import psutil

from stackops.profile.dotfiles_mapper import USER_EXAMPLE_MAPPER_PATH, load_dotfiles_mapper
from stackops.scripts.python.helpers.helpers_devops.routines_constants import (
    COLLECT_COMMAND,
    DAGU_MAPPER_ENTRY,
    DAGU_MAPPER_GROUP,
    DAGU_PROGRAM,
    DAGU_SCHEDULER_COMMANDS,
    SETUP_COMMAND,
    START_HINT,
    SYNC_COMMAND,
    WORKFLOW_SUFFIXES,
    FolderStanding,
)
from stackops.utils.source_of_truth import resolve_source_of_truth_path


# How routines stand on this machine. `dagu` is the program's path, or None when it is not installed. `scheduler_pids` are the running
# Dagu processes that start workflows when their time comes. `workflows` are the names of the workflow files in `workflow_folder`.
class RoutinesStanding(TypedDict):
    dagu: str | None
    dagu_version: str | None
    scheduler_pids: list[int]
    workflow_folder: str
    dotfiles_folder: str
    folder: FolderStanding
    workflows: list[str]


# Dagu's workflow folder on this machine, and the place the dotfiles keep it in.
def workflow_folders() -> tuple[Path, Path]:
    entry = load_dotfiles_mapper(USER_EXAMPLE_MAPPER_PATH)[DAGU_MAPPER_GROUP][DAGU_MAPPER_ENTRY]
    return Path(entry["original"]).expanduser().absolute(), resolve_source_of_truth_path(entry["self_managed"])


def read_routines_standing() -> RoutinesStanding:
    dagu = shutil.which(DAGU_PROGRAM)
    dagu_version: str | None = None
    if dagu is not None:
        asked = subprocess.run([dagu, "version"], capture_output=True, text=True, check=False)
        if asked.returncode != 0:
            raise RuntimeError(f"""`{dagu} version` ended with code {asked.returncode}: {" ".join((asked.stderr or asked.stdout).split())}""")
        dagu_version = asked.stdout.strip()
    scheduler_pids: list[int] = []
    for process in psutil.process_iter(["name", "cmdline"]):
        details = cast(dict[str, object], process.info)
        name, command_line = details["name"], details["cmdline"]
        if isinstance(name, str) and Path(name).stem == DAGU_PROGRAM and isinstance(command_line, list):
            if any(word in DAGU_SCHEDULER_COMMANDS for word in cast(list[str], command_line)[1:]):
                scheduler_pids.append(process.pid)
    workflow_folder, dotfiles_folder = workflow_folders()
    folder: FolderStanding
    if workflow_folder.is_dir():
        folder = "linked" if workflow_folder.is_symlink() and workflow_folder.resolve() == dotfiles_folder.resolve() else "local"
    else:
        folder = "stored" if dotfiles_folder.is_dir() else "absent"
    workflows = sorted(path.stem for path in workflow_folder.rglob("*") if path.suffix in WORKFLOW_SUFFIXES and path.is_file()) if workflow_folder.is_dir() else []
    return {
        "dagu": dagu,
        "dagu_version": dagu_version,
        "scheduler_pids": sorted(scheduler_pids),
        "workflow_folder": str(workflow_folder),
        "dotfiles_folder": str(dotfiles_folder),
        "folder": folder,
        "workflows": workflows,
    }


def describe_routines_standing(standing: RoutinesStanding) -> list[str]:
    lines: list[str] = []
    if standing["dagu"] is None:
        lines.append(f"""❌ Dagu:      not installed. Install it with `{SETUP_COMMAND}`.""")
    else:
        lines.append(f"""✅ Dagu:      {standing["dagu_version"]} ({standing["dagu"]})""")
    if standing["scheduler_pids"]:
        lines.append(f"""✅ Scheduler: running (pid {", ".join(str(pid) for pid in standing["scheduler_pids"])})""")
    else:
        lines.append("""⚠️  Scheduler: not running, so no routine runs when its time comes.""")
        lines.append(f"""             {START_HINT}""")
    count = len(standing["workflows"])
    counted = f"""{count} workflow{"" if count == 1 else "s"}"""
    match standing["folder"]:
        case "linked":
            lines.append(f"""✅ Workflows: {counted} in {standing["workflow_folder"]}""")
            lines.append(f"""             Kept in your dotfiles: the folder is a link to {standing["dotfiles_folder"]}.""")
        case "local":
            lines.append(f"""✅ Workflows: {counted} in {standing["workflow_folder"]}""")
            lines.append(f"""             On this machine only. Keep the folder in your dotfiles with `{COLLECT_COMMAND}`.""")
        case "stored":
            lines.append(f"""⚠️  Workflows: {standing["workflow_folder"]} is not on this machine, and your dotfiles hold it at {standing["dotfiles_folder"]}.""")
            lines.append(f"""             Link it here with `{SYNC_COMMAND}`.""")
        case "absent":
            lines.append(f"""❌ Workflows: {standing["workflow_folder"]} is not there. Create it with `{SETUP_COMMAND}`.""")
    return lines
