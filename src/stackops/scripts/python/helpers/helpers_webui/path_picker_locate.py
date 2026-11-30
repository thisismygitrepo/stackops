import os
import platform
import shutil
import stat
import subprocess
from pathlib import Path
from typing import Literal, TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.path_picker_browse import PickerProblem, resolve_typed
from stackops.scripts.python.helpers.helpers_webui.path_picker_constants import (
    HOME_PLACES,
    LOCATE_CANDIDATE_LIMIT,
    LOCATE_CHILD_LIMIT,
    LOCATE_ITEM_LIMIT,
    LOCATE_SEARCH_SECONDS,
    LOCATE_TIME_SLACK_SECONDS,
    LOCATE_WALK_DEPTH,
    LOCATE_WALK_FOLDERS,
    LOCATE_WALK_SKIPPED,
)

type DroppedKind = Literal["file", "folder"]


class DroppedChild(TypedDict):
    name: str
    kind: DroppedKind
    size: int | None


# What a browser tells about something dropped onto the page: never where it is. A folder comes with the names directly inside it, and
# `complete` says that list holds all of them.
class DroppedItem(TypedDict):
    name: str
    kind: DroppedKind
    size: int | None
    modified_ms: float | None
    children: list[DroppedChild]
    complete: bool


class LocateRequest(TypedDict):
    items: list[DroppedItem]
    base: str
    hints: list[str]


def _is_number(value: object) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)


def _parse_item(raw: object) -> DroppedItem | None:
    fields = cast(dict[str, object], raw) if isinstance(raw, dict) else {}
    name, kind, size, modified, children, complete = fields.get("name"), fields.get("kind"), fields.get("size"), fields.get("modified_ms"), fields.get("children"), fields.get("complete")
    if not isinstance(name, str) or name in ("", ".", "..") or "/" in name or kind not in ("file", "folder") or not isinstance(children, list) or not isinstance(complete, bool):
        return None
    if kind == "file" and (not isinstance(size, int) or isinstance(size, bool) or not _is_number(modified)):
        return None
    parsed: list[DroppedChild] = []
    for child in cast(list[object], children)[:LOCATE_CHILD_LIMIT]:
        child_fields = cast(dict[str, object], child) if isinstance(child, dict) else {}
        child_name, child_kind, child_size = child_fields.get("name"), child_fields.get("kind"), child_fields.get("size")
        if not isinstance(child_name, str) or child_kind not in ("file", "folder") or not (child_size is None or (isinstance(child_size, int) and not isinstance(child_size, bool))):
            return None
        parsed.append({"name": child_name, "kind": child_kind, "size": child_size})
    return {
        "name": name, "kind": kind, "size": size if isinstance(size, int) else None, "modified_ms": float(cast(float, modified)) if _is_number(modified) else None,
        "children": parsed, "complete": complete and len(parsed) == len(cast(list[object], children)),
    }


def parse_locate_request(body: object) -> LocateRequest | PickerProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    items, base, hints = payload.get("items"), payload.get("base"), payload.get("hints")
    if not isinstance(items, list) or not isinstance(base, str) or not isinstance(hints, list) or not 0 < len(cast(list[object], items)) <= LOCATE_ITEM_LIMIT:
        return PickerProblem(status=400, message="Send `items`, `base` and `hints`.")
    parsed = [_parse_item(item) for item in cast(list[object], items)]
    if any(item is None for item in parsed):
        return PickerProblem(status=400, message="Each item needs a name, whether it is a file or a folder, and what the browser knows of it.")
    return {"items": [item for item in parsed if item is not None], "base": base, "hints": [hint for hint in cast(list[object], hints) if isinstance(hint, str) and hint != ""]}


# Every place on this machine that holds something by this name, as the system's file index knows it: Spotlight on macOS, the locate database
# on Linux. Nothing where there is no index, and nothing when it takes too long.
def _search_index(name: str) -> list[Path]:
    system = platform.system()
    locate = shutil.which("plocate") or shutil.which("locate")
    if system == "Darwin" and shutil.which("mdfind") is not None:
        command = ["mdfind", "-name", name]
    elif system == "Linux" and locate is not None:
        command = [locate, "--limit", str(LOCATE_CANDIDATE_LIMIT), "--basename", f"""\\{name}"""]
    else:
        return []
    try:
        completed = subprocess.run(command, stdin=subprocess.DEVNULL, capture_output=True, text=True, check=False, timeout=LOCATE_SEARCH_SECONDS)
    except (OSError, subprocess.TimeoutExpired):
        return []
    return [Path(line) for line in completed.stdout.splitlines() if Path(line).name == name][:LOCATE_CANDIDATE_LIMIT]


# The places under one folder that hold something by this name, a few levels down. Hidden folders and the ones that only hold what tools
# put there are passed over, and the walk ends at a fixed number of folders, so a huge tree costs no more than a small one.
def _walk_for(name: str, root: Path) -> list[Path]:
    found: list[Path] = []
    level = [root]
    seen = 0
    for _depth in range(LOCATE_WALK_DEPTH):
        deeper: list[Path] = []
        for folder in level:
            seen += 1
            if seen > LOCATE_WALK_FOLDERS:
                return found
            try:
                with os.scandir(folder) as listed:
                    for entry in listed:
                        if entry.name == name:
                            found.append(Path(entry.path))
                        if entry.is_dir(follow_symlinks=False) and not entry.name.startswith(".") and entry.name not in LOCATE_WALK_SKIPPED:
                            deeper.append(Path(entry.path))
            except OSError:
                continue
        level = deeper
    return found


def _is_same(candidate: Path, item: DroppedItem) -> bool:
    try:
        found = candidate.stat()
    except OSError:
        return False
    if item["kind"] == "file":
        return stat.S_ISREG(found.st_mode) and found.st_size == item["size"] and item["modified_ms"] is not None and abs(found.st_mtime - item["modified_ms"] / 1000) <= LOCATE_TIME_SLACK_SECONDS
    # An empty folder looks like every other empty folder of its name, so it is never taken for the one that was dropped.
    if not stat.S_ISDIR(found.st_mode) or len(item["children"]) == 0:
        return False
    try:
        with os.scandir(candidate) as listed:
            present = {entry.name: entry for entry in listed}
    except OSError:
        return False
    if item["complete"] and set(present) != {child["name"] for child in item["children"]}:
        return False
    for child in item["children"]:
        entry = present.get(child["name"])
        try:
            if entry is None or entry.is_dir() != (child["kind"] == "folder") or (child["kind"] == "file" and entry.stat().st_size != child["size"]):
                return False
        except OSError:
            return False
    return True


# Where each dropped item lives on this machine, or None for one that is not found: the folders it most likely came from are looked in first,
# then the system's file index is asked, then the working folder is walked a few levels down. A match is the same name with the same size and
# change time, or for a folder the same content list.
def locate_items(request: LocateRequest) -> list[str | None]:
    home = Path.home()
    working = resolve_typed("", base_directory=request["base"])
    parents = [*(resolve_typed(hint, base_directory=request["base"]) for hint in request["hints"]), working, home, *(home / name for _place, _label, name in HOME_PLACES)]
    found: list[str | None] = []
    for item in request["items"]:
        name = item["name"]
        match = next((parent / name for parent in parents if _is_same(parent / name, item)), None)
        if match is None:
            match = next((candidate for candidate in _search_index(name) if _is_same(candidate, item)), None)
        if match is None:
            match = next((candidate for candidate in _walk_for(name, root=working) if _is_same(candidate, item)), None)
        found.append(None if match is None else str(match))
    return found
