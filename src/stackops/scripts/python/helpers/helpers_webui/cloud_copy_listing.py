import json
import re
import subprocess
from dataclasses import dataclass
from datetime import datetime
from pathlib import PurePosixPath
from typing import Literal, TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.cloud_copy_constants import (
    LIST_ENTRY_LIMIT,
    LIST_TIMEOUT_SECONDS,
    RCLONE_READ_FLAGS,
    REMOTE_NAME_PATTERN,
    SIZE_TIMEOUT_SECONDS,
)

MISSING_MARKERS: tuple[str, ...] = ("directory not found", "object not found", "file not found", "no such file or directory")
ACCOUNT_MARKERS: tuple[str, ...] = ("didn't find section in config file", "failed to create file system", "config file doesn't contain")


# Why a place in cloud storage could not be read, as a sentence for the page and the HTTP status that goes with it.
@dataclass(frozen=True)
class ListingProblem:
    status: int
    message: str


class RemoteEntry(TypedDict):
    name: str
    kind: Literal["folder", "file"]
    size: int | None
    modified: float | None


# What one folder of a cloud account holds, folders first. `path` is the folder without slashes at its ends, and empty for the top one.
# `capped` says the folder holds more than is listed here.
class RemoteListing(TypedDict):
    remote: str
    path: str
    entries: list[RemoteEntry]
    capped: bool


# How much a folder in cloud storage holds, counted by the service or by walking it.
class RemoteSize(TypedDict):
    files: int
    bytes: int


@dataclass(frozen=True)
class RemotePlace:
    remote: str
    path: str

    @property
    def spec(self) -> str:
        return f"""{self.remote}:{self.path}"""


# A place named by the page, checked before it reaches rclone: the account by the characters a name may have, so it is never read as an
# option or as a connection written out in full, and the folder without steps that lead out of it.
def parse_place(remote: str, path: str) -> RemotePlace | ListingProblem:
    if re.fullmatch(REMOTE_NAME_PATTERN, remote) is None:
        return ListingProblem(status=400, message="Name one of the cloud accounts rclone has.")
    parts = [part for part in PurePosixPath(path.replace("\\", "/")).parts if part not in ("/", "")]
    if ".." in parts:
        return ListingProblem(status=400, message="A folder in cloud storage is named from the top, without `..` steps.")
    return RemotePlace(remote=remote, path="/".join(parts))


def _stamp(text: object) -> float | None:
    if not isinstance(text, str):
        return None
    try:
        return datetime.fromisoformat(text).timestamp()
    except ValueError:
        return None


def _failure(place: RemotePlace, stderr: str) -> ListingProblem:
    said = stderr.lower()
    lines = [line.strip() for line in stderr.splitlines() if line.strip()]
    last = re.sub(r"^\d{4}/\d\d/\d\d \d\d:\d\d:\d\d \w+\s*: ", "", lines[-1]) if lines else "rclone gave no reason."
    if any(marker in said for marker in ACCOUNT_MARKERS):
        return ListingProblem(status=404, message=f"""rclone has no usable cloud account named {place.remote}. {last}""")
    if any(marker in said for marker in MISSING_MARKERS):
        return ListingProblem(status=404, message=f"""There is no folder {place.path or "at the top"} in {place.remote}.""")
    return ListingProblem(status=502, message=f"""{place.remote} did not answer as expected. {last}""")


def _rclone(arguments: list[str], timeout: float) -> subprocess.CompletedProcess[str] | ListingProblem:
    try:
        return subprocess.run(["rclone", *arguments, *RCLONE_READ_FLAGS], capture_output=True, text=True, check=False, timeout=timeout)
    except FileNotFoundError:
        return ListingProblem(status=503, message="rclone is not installed on this machine.")
    except subprocess.TimeoutExpired:
        return ListingProblem(status=504, message="The cloud did not answer in time.")


def list_remote_folder(place: RemotePlace) -> RemoteListing | ListingProblem:
    # The service's own change time is asked for: the time kept with a file costs one more request per file on some services.
    completed = _rclone(["lsjson", place.spec, "--no-mimetype", "--use-server-modtime"], timeout=LIST_TIMEOUT_SECONDS)
    match completed:
        case ListingProblem():
            return completed
        case _:
            pass
    if completed.returncode != 0:
        return _failure(place=place, stderr=completed.stderr)
    try:
        rows: object = json.loads(completed.stdout)
    except json.JSONDecodeError:
        return ListingProblem(status=502, message=f"""What {place.remote} listed could not be read.""")
    entries: list[RemoteEntry] = []
    for row in cast(list[object], rows) if isinstance(rows, list) else []:
        if not isinstance(row, dict):
            continue
        item = cast(dict[str, object], row)
        name, size, is_folder = item.get("Name"), item.get("Size"), item.get("IsDir") is True
        if not isinstance(name, str) or name == "":
            continue
        entries.append(
            {"name": name, "kind": "folder" if is_folder else "file", "size": size if isinstance(size, int) and size >= 0 and not is_folder else None, "modified": _stamp(item.get("ModTime"))}
        )
    entries.sort(key=lambda entry: (entry["kind"] != "folder", entry["name"].casefold()))
    return {"remote": place.remote, "path": place.path, "entries": entries[:LIST_ENTRY_LIMIT], "capped": len(entries) > LIST_ENTRY_LIMIT}


def measure_remote_folder(place: RemotePlace) -> RemoteSize | ListingProblem:
    completed = _rclone(["size", place.spec, "--json"], timeout=SIZE_TIMEOUT_SECONDS)
    match completed:
        case ListingProblem():
            return completed
        case _:
            pass
    if completed.returncode != 0:
        return _failure(place=place, stderr=completed.stderr)
    try:
        counted: object = json.loads(completed.stdout)
    except json.JSONDecodeError:
        return ListingProblem(status=502, message=f"""What {place.remote} counted could not be read.""")
    numbers = cast(dict[str, object], counted) if isinstance(counted, dict) else {}
    files, size = numbers.get("count"), numbers.get("bytes")
    if not isinstance(files, int) or not isinstance(size, int):
        return ListingProblem(status=502, message=f"""What {place.remote} counted could not be read.""")
    return {"files": files, "bytes": size}
