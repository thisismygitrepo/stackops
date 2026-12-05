import json
import shutil
from typing import Literal, TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.cloud_sync_constants import LISTING_FLAGS, LISTING_ROWS_LIMIT, LISTING_TIMEOUT_SECONDS, MISSING_FOLDER_MARKER
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_rclone import RcloneJob, SyncProblem, failure_words, run_rclone
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_sides import CloudSide, side_argument
from stackops.utils.cloud.default_remote import DefaultRcloneRemoteConfigError, read_default_rclone_remote
from stackops.utils.cloud.defaults import BUILTIN_DEFAULT_CLOUD_ROOT, resolve_cloud_root

# What stands between this machine and a sync: no rclone, no cloud account in rclone, or accounts that could not be read.
type CloudsProblem = Literal["no_rclone", "no_clouds", "unreadable"]


# `kind` is the service behind the name, as rclone calls it ("drive", "onedrive").
class CloudAccount(TypedDict):
    name: str
    kind: str


# The cloud accounts rclone has on this machine. `chosen` is the one StackOps uses when none is named, or empty. `root` is the folder under
# which the command keeps a copy of a folder of this machine "at the same place".
class CloudsState(TypedDict):
    problem: CloudsProblem | None
    detail: str
    clouds: list[CloudAccount]
    chosen: str
    root: str


class CloudEntry(TypedDict):
    name: str
    folder: bool
    size: int | None
    modified: str


# What a cloud folder holds at its top. `missing` says the folder is not there, which is not a failure: a sync makes it.
class CloudListing(TypedDict):
    cloud: str
    path: str
    missing: bool
    entries: list[CloudEntry]
    folders: int
    files: int
    cut: bool


def read_clouds() -> CloudsState:
    state: CloudsState = {"problem": None, "detail": "", "clouds": [], "chosen": "", "root": BUILTIN_DEFAULT_CLOUD_ROOT}
    try:
        state["root"] = resolve_cloud_root(root=None)
    except ValueError as error:
        return {**state, "problem": "unreadable", "detail": str(error)}
    if shutil.which("rclone") is None:
        return {**state, "problem": "no_rclone"}
    # The long list gives each account's service and nothing else of its settings, which hold its sign-in.
    output = run_rclone(RcloneJob(process=None, stopped=False), ["listremotes", "--long", "--use-json-log"], piped="", timeout=LISTING_TIMEOUT_SECONDS)
    if output.code != 0:
        return {**state, "problem": "unreadable", "detail": failure_words(output)}
    clouds: list[CloudAccount] = [
        {"name": name.strip(), "kind": kind.strip()} for name, _colon, kind in (line.partition(":") for line in output.stdout.splitlines()) if name.strip() != ""
    ]
    if len(clouds) == 0:
        return {**state, "problem": "no_clouds"}
    try:
        chosen = read_default_rclone_remote()
    except DefaultRcloneRemoteConfigError:
        chosen = ""
    return {**state, "clouds": clouds, "chosen": chosen if any(cloud["name"] == chosen for cloud in clouds) else ""}


# Reads one folder of a cloud, not what is under its folders. Nothing is changed by it.
def list_cloud_folder(side: CloudSide) -> CloudListing | SyncProblem:
    listing: CloudListing = {"cloud": side.cloud, "path": side.path, "missing": False, "entries": [], "folders": 0, "files": 0, "cut": False}
    output = run_rclone(
        RcloneJob(process=None, stopped=False), ["lsjson", side_argument(side), "--no-mimetype", "--use-json-log", *LISTING_FLAGS], piped="", timeout=LISTING_TIMEOUT_SECONDS
    )
    if output.code != 0:
        said = failure_words(output)
        return {**listing, "missing": True} if MISSING_FOLDER_MARKER in said else SyncProblem(status=502, kind="failed", message=said)
    try:
        rows: object = json.loads(output.stdout)
    except json.JSONDecodeError:
        return SyncProblem(status=502, kind="failed", message="rclone listed the folder in a form that could not be read.")
    entries: list[CloudEntry] = []
    for row in cast(list[object], rows) if isinstance(rows, list) else []:
        match row:
            case {"Name": str() as name, "IsDir": bool() as folder}:
                size = cast(dict[str, object], row).get("Size")
                modified = cast(dict[str, object], row).get("ModTime")
                entries.append({"name": name, "folder": folder, "size": size if isinstance(size, int) and not folder and size >= 0 else None, "modified": modified if isinstance(modified, str) else ""})
            case _:
                continue
    entries.sort(key=lambda entry: (not entry["folder"], entry["name"].casefold()))
    folders = sum(entry["folder"] for entry in entries)
    return {**listing, "entries": entries[:LISTING_ROWS_LIMIT], "folders": folders, "files": len(entries) - folders, "cut": len(entries) > LISTING_ROWS_LIMIT}
