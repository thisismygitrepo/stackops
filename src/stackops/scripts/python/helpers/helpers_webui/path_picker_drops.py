import secrets
import shutil
import time
from pathlib import Path
from typing import TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.path_picker_browse import PickerProblem, dropped_root
from stackops.scripts.python.helpers.helpers_webui.path_picker_constants import DROPPED_BATCH_PATTERN, DROPPED_BATCH_STAMP, DROPPED_SPARE_BYTES


# One drop that had to be copied here: a folder of its own under the dropped root, named by when it was made.
class DropBatch(TypedDict):
    batch: str
    folder: str


def _megabytes(size: int) -> str:
    return f"""{size / 1_000_000:,.0f} MB"""


def start_batch(body: object) -> DropBatch | PickerProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    expected = payload.get("bytes")
    if not isinstance(expected, int) or isinstance(expected, bool) or expected < 0:
        return PickerProblem(status=400, message="Send `bytes`, the size of what was dropped.")
    root = dropped_root()
    root.mkdir(parents=True, exist_ok=True)
    free = shutil.disk_usage(root).free
    if expected + DROPPED_SPARE_BYTES > free:
        return PickerProblem(status=507, message=f"""This machine's disk has no room for it: the drop is {_megabytes(expected)} and {_megabytes(free)} is free.""")
    batch = f"""{time.strftime(DROPPED_BATCH_STAMP)}-{secrets.token_hex(2)}"""
    folder = root / batch
    folder.mkdir()
    return {"batch": batch, "folder": str(folder)}


def find_batch(batch: str) -> Path | PickerProblem:
    folder = dropped_root() / batch
    if DROPPED_BATCH_PATTERN.fullmatch(batch) is None or not folder.is_dir():
        return PickerProblem(status=404, message="That drop is not known on this machine.")
    return folder


# Where one file of a drop is written: inside its batch folder, under the path it had within what was dropped.
def batch_file_target(batch: str, relative: str) -> Path | PickerProblem:
    folder = find_batch(batch)
    if isinstance(folder, PickerProblem):
        return folder
    parts = relative.replace("\\", "/").split("/")
    if relative == "" or any(part in ("", ".", "..") or ":" in part or "\x00" in part for part in parts):
        return PickerProblem(status=400, message="A dropped file needs a plain path inside the drop.")
    target = folder.joinpath(*parts)
    if target.exists():
        return PickerProblem(status=409, message=f"""{relative} was already saved in this drop.""")
    return target


def remove_batch(batch: str) -> dict[str, bool] | PickerProblem:
    folder = find_batch(batch)
    if isinstance(folder, PickerProblem):
        return folder
    shutil.rmtree(folder)
    return {"removed": True}
