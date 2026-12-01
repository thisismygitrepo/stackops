import os
import platform
from itertools import islice
from pathlib import Path

from stackops.scripts.python.helpers.helpers_webui.cloud_mount_constants import DEFAULT_MOUNT_ROOT, FOLDER_COUNT_LIMIT
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_live import canonical_place, read_mount_table
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_model import PlaceCheck, PlaceTarget, PlaceVerdict


# What sits where one account would appear. rclone mounts onto an empty folder on macOS and Linux, and makes the folder itself on Windows,
# where one that is already there is in the way. A folder that is not there yet is made, so the nearest folder above it has to allow that.
def _judge(place: str, mounted: set[str], system_name: str) -> tuple[PlaceVerdict, int]:
    if place in mounted:
        return "mounted", 0
    path = Path(place)
    try:
        if not path.exists():
            above = next((parent for parent in path.parents if parent.exists()), None)
            return ("new", 0) if above is not None and above.is_dir() and os.access(above, os.W_OK | os.X_OK) else ("blocked", 0)
        if not path.is_dir():
            return "file", 0
        if system_name == "Windows":
            return "exists", 0
        holds = len(list(islice(path.iterdir(), FOLDER_COUNT_LIMIT)))
    except OSError:
        return "blocked", 0
    return ("not_empty", holds) if holds > 0 else ("empty", 0)


# Where the chosen accounts would appear for a typed folder, the way the command places them: one account at the folder itself, several
# each in a folder named after it inside. No folder typed is the command's usual place, which always holds one folder per account.
def check_mount_place(text: str, base_directory: str, names: list[str]) -> PlaceCheck:
    usual = text.strip() == ""
    folder = canonical_place(text=DEFAULT_MOUNT_ROOT if usual else text.strip(), base_directory=base_directory)
    mounted = {entry.place for entry in read_mount_table()}
    system_name = platform.system()
    targets: list[PlaceTarget] = []
    for name in names:
        place = str(Path(folder) / name) if usual or len(names) > 1 else folder
        verdict, holds = _judge(place=place, mounted=mounted, system_name=system_name)
        targets.append({"name": name, "place": place, "verdict": verdict, "holds": holds})
    return {"folder": folder, "usual": usual, "targets": targets}
