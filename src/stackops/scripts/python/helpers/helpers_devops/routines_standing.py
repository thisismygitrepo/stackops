import shutil
import socket
import subprocess
from pathlib import Path
from typing import TypedDict, cast

import psutil
import yaml

from stackops.profile.dotfiles_mapper import USER_EXAMPLE_MAPPER_PATH, load_dotfiles_mapper
from stackops.scripts.python.helpers.helpers_devops.routines_constants import (
    COLLECT_COMMAND,
    DAGU_DEFAULT_HOST,
    DAGU_DEFAULT_PORT,
    DAGU_MAPPER_ENTRY,
    DAGU_MAPPER_GROUP,
    DAGU_PROGRAM,
    DAGU_SCHEDULER_COMMANDS,
    DAGU_SETTINGS_MAPPER_ENTRY,
    DAGU_WEB_COMMANDS,
    SETUP_COMMAND,
    START_HINT,
    SYNC_COMMAND,
    FolderStanding,
)
from stackops.scripts.python.helpers.helpers_devops.routines_workflows import RoutineSummary, read_routines
from stackops.utils.source_of_truth import resolve_source_of_truth_path


# How routines stand on this machine. `dagu` is the program's path, or None when it is not installed. `scheduler_pids` are the running
# Dagu processes that start workflows when their time comes, and `web_pids` the ones that serve Dagu's web page, which is at
# `web_address` as Dagu's settings name it. `machine` is this machine's name as a starter's guard writes it. `routines` are the workflow
# files in `workflow_folder`.
class RoutinesStanding(TypedDict):
    dagu: str | None
    dagu_version: str | None
    scheduler_pids: list[int]
    web_pids: list[int]
    web_address: str
    machine: str
    workflow_folder: str
    dotfiles_folder: str
    folder: FolderStanding
    routines: list[RoutineSummary]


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
    web_pids: list[int] = []
    for process in psutil.process_iter(["name", "cmdline"]):
        details = cast(dict[str, object], process.info)
        name, command_line = details["name"], details["cmdline"]
        if isinstance(name, str) and Path(name).stem == DAGU_PROGRAM and isinstance(command_line, list):
            words = cast(list[str], command_line)[1:]
            if any(word in DAGU_SCHEDULER_COMMANDS for word in words):
                scheduler_pids.append(process.pid)
            if any(word in DAGU_WEB_COMMANDS for word in words):
                web_pids.append(process.pid)
    settings_file = Path(load_dotfiles_mapper(USER_EXAMPLE_MAPPER_PATH)[DAGU_MAPPER_GROUP][DAGU_SETTINGS_MAPPER_ENTRY]["original"]).expanduser()
    loaded_settings: object = yaml.safe_load(settings_file.read_text(encoding="utf-8")) if settings_file.is_file() else None
    settings = cast(dict[str, object], loaded_settings) if isinstance(loaded_settings, dict) else {}
    tls = settings.get("tls")
    secured = isinstance(tls, dict) and bool(cast(dict[str, object], tls).get("cert_file"))
    web_address = f"""{"https" if secured else "http"}://{settings.get("host") or DAGU_DEFAULT_HOST}:{settings.get("port") or DAGU_DEFAULT_PORT}{settings.get("base_path") or ""}"""
    machine = socket.gethostname().partition(".")[0]
    workflow_folder, dotfiles_folder = workflow_folders()
    folder: FolderStanding
    if workflow_folder.is_dir():
        folder = "linked" if workflow_folder.is_symlink() and workflow_folder.resolve() == dotfiles_folder.resolve() else "local"
    else:
        folder = "stored" if dotfiles_folder.is_dir() else "absent"
    return {
        "dagu": dagu,
        "dagu_version": dagu_version,
        "scheduler_pids": sorted(scheduler_pids),
        "web_pids": sorted(web_pids),
        "web_address": web_address,
        "machine": machine,
        "workflow_folder": str(workflow_folder),
        "dotfiles_folder": str(dotfiles_folder),
        "folder": folder,
        "routines": read_routines(workflow_folder=workflow_folder, machine=machine) if workflow_folder.is_dir() else [],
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
    count = len(standing["routines"])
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
    for routine in standing["routines"]:
        if routine["problem"] is not None:
            lines.append(f"""   ❌ {routine["name"]}: could not be read. {routine["problem"]}""")
            continue
        match routine["reach"]:
            case "this_machine":
                where = "this machine only"
            case "another_machine":
                where = f"""only on {routine["machine"]}, not here"""
            case "every_machine":
                where = "every machine that reads the file"
            case "own_conditions":
                where = "under its own conditions"
        runs = routine["command"] if routine["steps"] <= 1 else f"""{routine["command"]} (first of {routine["steps"]} steps)"""
        lines.append(f"""   • {routine["name"]}: {routine["schedule"] or "not scheduled"}; {where}; {runs or "no command"}""")
    if standing["web_pids"]:
        lines.append(f"""✅ Runs:      what ran, how long it took and its output are on Dagu's page, {standing["web_address"]}""")
    else:
        lines.append(f"""ℹ️  Runs:      what ran, how long it took and its output are on Dagu's page, {standing["web_address"]}, once Dagu is running.""")
    return lines
