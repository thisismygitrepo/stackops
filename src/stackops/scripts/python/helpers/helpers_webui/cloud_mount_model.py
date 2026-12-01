from dataclasses import dataclass
from typing import Literal, TypedDict

# What keeps a mount alive: a process left on its own, a terminal session, some other program (a terminal it was typed into), or nothing this
# account can see (the system lists the mount, and no process of this account holds it).
type KeptBy = Literal["background", "tmux", "tuios", "mprocs", "other", "unseen"]
type ConfigState = Literal["ok", "missing", "unreadable"]
# What sits where a mount should appear: nothing yet, an empty folder, a folder holding something, a mount, a file, a folder that is in the
# way (Windows makes the folder itself), or a place that cannot be made.
type PlaceVerdict = Literal["new", "empty", "not_empty", "mounted", "file", "exists", "blocked"]


# A program using a mounted folder: its working folder or one of its open files is inside.
class Holder(TypedDict):
    pid: int
    name: str


# Why something could not be read or done, as a sentence for the page. `detail` holds rclone's own last words, `hint` what to try and `log`
# the file with the rest.
@dataclass(frozen=True)
class MountProblem:
    status: int
    message: str
    detail: str
    hint: str
    log: str


# One place a cloud account is mounted at, or is being mounted at. `mounted` is whether the system lists it; a process without it is still
# starting, or stuck. `inside` is the folder of the account that is mounted, empty for all of it. `pid` and `since` are the process that
# holds it, None when this account cannot see one.
class LiveMount(TypedDict):
    place: str
    inside: str
    mounted: bool
    read_only: bool
    by: KeptBy
    by_name: str
    pid: int | None
    since: float | None


# A cloud account rclone knows. `kind` is the service as rclone calls it ("drive", "s3"); `over` is what a view onto another account or a
# folder points at, and `provider` who runs an S3 store. Nothing else of its settings leaves the server.
class CloudRemote(TypedDict):
    name: str
    kind: str
    over: str
    provider: str
    usual_place: str
    mounts: list[LiveMount]


class ProgramNeed(TypedDict):
    found: bool
    path: str
    version: str
    can_mount: bool


# The layer that lets a program add a folder to this system. `loaded` is whether macFUSE's part of the system is running now, None where
# that does not apply. `installer` is the package manager a Linux machine has, for the command that gets the layer.
class LayerNeed(TypedDict):
    found: bool
    name: str
    loaded: bool | None
    installer: str


# The terminal programs a mount can be kept in on this machine, and the one the person uses by default.
class SessionKeepers(TypedDict):
    found: list[str]
    usual: str


class MountNeeds(TypedDict):
    rclone: ProgramNeed
    layer: LayerNeed
    sessions: SessionKeepers
    can_open: bool


class MountState(TypedDict):
    system: str
    needs: MountNeeds
    config: ConfigState
    config_path: str
    config_detail: str
    default_root: str
    remotes: list[CloudRemote]


class PlaceTarget(TypedDict):
    name: str
    place: str
    verdict: PlaceVerdict
    holds: int


# Where each chosen account would appear for one typed folder: the folder itself for one account, a folder named after each for several.
class PlaceCheck(TypedDict):
    folder: str
    usual: bool
    targets: list[PlaceTarget]


class StartedMount(TypedDict):
    remote: str
    place: str
    already: bool
    pid: int | None
    log: str


# How ending a mount went. One that programs are using is left mounted unless the page says to go on: `ended` is then false and `holders`
# names the programs.
class EndedMount(TypedDict):
    place: str
    ended: bool
    holders: list[Holder]


class OpenedMount(TypedDict):
    place: str
