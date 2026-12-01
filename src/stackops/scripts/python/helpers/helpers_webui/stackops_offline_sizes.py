import os
import platform
import time
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.stackops_guide_constants import SETTINGS_LEFT_OUT, SIZE_WALK_SECONDS
from stackops.scripts.python.helpers.helpers_webui.stackops_offline_state import read_runtime_folders


class Measure(TypedDict):
    bytes: int
    files: int
    capped: bool


class OfflineSizes(TypedDict):
    programs: Measure
    settings: Measure
    runtime: Measure


# The files under one folder added up, links counted as links. `left_out` is a folder name that is passed over wherever it turns up, and a
# folder too big to add up in the time given comes back `capped`, with what was counted until then.
def measure_folder(root: Path, left_out: str, seconds: float) -> Measure:
    deadline = time.monotonic() + seconds
    total = 0
    files = 0
    waiting = [str(root)]
    while waiting:
        if time.monotonic() > deadline:
            return {"bytes": total, "files": files, "capped": True}
        try:
            with os.scandir(waiting.pop()) as entries:
                for entry in entries:
                    if entry.name == left_out:
                        continue
                    if entry.is_dir(follow_symlinks=False):
                        waiting.append(entry.path)
                    else:
                        files += 1
                        total += entry.stat(follow_symlinks=False).st_size
        except OSError:
            continue
    return {"bytes": total, "files": files, "capped": False}


# How much a build would copy from this machine, part by part, before the archive compresses it.
def read_offline_sizes() -> OfflineSizes:
    from stackops.utils.installer_utils import installer_offline_constants as constants

    system_name = platform.system()
    install_path = constants.resolve_install_path(system_name=system_name)
    programs = [install_path.joinpath(constants.resolve_binary_source_name(binary_name=name, system_name=system_name)) for name in constants.BINARY_NAMES]
    present = [program for program in programs if program.exists()]
    runtime_folders, runtime_gap = read_runtime_folders()
    runtime: Measure = {"bytes": 0, "files": 0, "capped": False}
    for folder in runtime_folders if runtime_gap == "" else []:
        part = measure_folder(root=folder, left_out="", seconds=SIZE_WALK_SECONDS)
        runtime = {"bytes": runtime["bytes"] + part["bytes"], "files": runtime["files"] + part["files"], "capped": runtime["capped"] or part["capped"]}
    return {
        "programs": {"bytes": sum(program.stat().st_size for program in present), "files": len(present), "capped": False},
        "settings": measure_folder(root=constants.CONFIG_ROOT, left_out=SETTINGS_LEFT_OUT, seconds=SIZE_WALK_SECONDS),
        "runtime": runtime,
    }
