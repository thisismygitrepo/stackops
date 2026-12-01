import re
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.cloud_sync_rclone import SyncProblem
from stackops.scripts.python.helpers.helpers_webui.security_paths import resolve_typed_path
from stackops.utils.cloud.default_remote import DefaultRcloneRemoteConfigError, read_default_rclone_remote
from stackops.utils.cloud.rclone_wrapper import get_remote_path

# A cloud's name as rclone allows it. It is checked because the name opens an argument handed to rclone, which reads a leading dash as an option.
CLOUD_NAME = re.compile(r"[\w.+@][\w.+@ -]*")
# What the command takes in place of a cloud folder to mean "the same place as on this machine".
SAME_PLACE = "^"


@dataclass(frozen=True)
class LocalSide:
    path: str


@dataclass(frozen=True)
class CloudSide:
    cloud: str
    path: str


type Side = LocalSide | CloudSide


# `path` is None for a cloud whose folder is not named yet.
class SideView(TypedDict):
    kind: Literal["local", "cloud"]
    cloud: str
    path: str | None


class SidesView(TypedDict):
    source: SideView | None
    target: SideView | None


# One end of a sync as the command reads it: `cloud:folder` is a place in a cloud, `:folder` the same in the cloud StackOps uses when none is
# named, and anything else a folder on this machine ("C:/…" included), read from the working folder.
def read_side(text: str, base_directory: str) -> Side | SyncProblem:
    typed = text.strip()
    if typed.startswith(":"):
        try:
            typed = f"""{read_default_rclone_remote()}{typed}"""
        except DefaultRcloneRemoteConfigError:
            return SyncProblem(status=409, kind="no_default", message="This names no cloud, and StackOps has not been told which one to use when none is named.")
    if ":" in typed and typed[1:2] != ":":
        cloud, _colon, folder = typed.partition(":")
        if CLOUD_NAME.fullmatch(cloud) is None:
            return SyncProblem(status=400, kind="bad_request", message=f"""{cloud} is not a name a cloud can have.""")
        return CloudSide(cloud=cloud, path=folder if folder == SAME_PLACE else folder.strip("/"))
    if typed == "":
        return SyncProblem(status=400, kind="bad_request", message="A side of the sync is not named.")
    return LocalSide(path=str(resolve_typed_path(typed, base_directory=base_directory)))


# Both ends of a sync, one on this machine and one in a cloud, which is what the view shows. A cloud folder given as "^" is worked out from the
# folder on this machine, the way the command does it: its place under the home folder, under `root`.
def read_pair(source: str, target: str, root: str, base_directory: str) -> tuple[Side, Side] | SyncProblem:
    ends: list[Side] = []
    for text in (source, target):
        side = read_side(text, base_directory=base_directory)
        match side:
            case SyncProblem():
                return side
            case LocalSide() | CloudSide():
                ends.append(side)
    match ends:
        case [LocalSide() as local, CloudSide() as cloud]:
            return local, _placed(cloud, local=local, root=root)
        case [CloudSide() as cloud, LocalSide() as local]:
            return _placed(cloud, local=local, root=root), local
        case [CloudSide(), CloudSide()]:
            return SyncProblem(status=422, kind="not_a_pair", message="Both sides are in a cloud. This view syncs a folder on this computer with one in a cloud.")
        case _:
            return SyncProblem(status=422, kind="not_a_pair", message="Both sides are on this computer. One of them has to be a folder in a cloud.")


def _placed(cloud: CloudSide, local: LocalSide, root: str) -> CloudSide:
    if cloud.path != SAME_PLACE:
        return cloud
    return CloudSide(cloud=cloud.cloud, path=get_remote_path(local_path=Path(local.path), root=root, os_specific=False, rel2home=True, strict=False).as_posix())


# What rclone and the command are handed for a side.
def side_argument(side: Side) -> str:
    match side:
        case LocalSide():
            return side.path
        case CloudSide():
            return f"""{side.cloud}:{side.path}"""


def side_view(side: Side) -> SideView:
    match side:
        case LocalSide():
            return {"kind": "local", "cloud": "", "path": side.path}
        case CloudSide():
            return {"kind": "cloud", "cloud": side.cloud, "path": side.path}


# What a view opened with a source, a target or both starts from. One side alone is read by itself; a "^" then has nothing to be worked out from
# and names no folder yet.
def read_sides(source: str, target: str, root: str, base_directory: str) -> SidesView | SyncProblem:
    if source.strip() != "" and target.strip() != "":
        pair = read_pair(source=source, target=target, root=root, base_directory=base_directory)
        match pair:
            case SyncProblem():
                return pair
            case (first, second):
                return {"source": side_view(first), "target": side_view(second)}
    views: list[SideView | None] = []
    for text in (source, target):
        if text.strip() == "":
            views.append(None)
            continue
        side = read_side(text, base_directory=base_directory)
        match side:
            case SyncProblem():
                return side
            case CloudSide():
                views.append({**side_view(side), "path": None if side.path == SAME_PLACE else side.path})
            case LocalSide():
                views.append(side_view(side))
    return {"source": views[0], "target": views[1]}
