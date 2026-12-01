import os
from dataclasses import dataclass
from pathlib import Path

import psutil

from stackops.scripts.python.helpers.helpers_webui.cloud_mount_constants import MOUNT_COMMANDS, ORPHAN_PARENTS, READ_ONLY_FLAG, SESSION_PROGRAMS
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_model import Holder, KeptBy, LiveMount


@dataclass(frozen=True)
class TableMount:
    device: str
    place: str
    fuse: bool
    read_only: bool


@dataclass(frozen=True)
class MountProcess:
    pid: int
    since: float
    remote: str
    inside: str
    place: str
    read_only: bool
    by: KeptBy
    by_name: str


# A path as the system's list of mounts writes it: the folder it is in with its links followed, and the name as given. The path itself is
# never looked at, since a mount whose program hangs would make that wait.
def canonical_place(text: str, base_directory: str) -> str:
    typed = Path(os.path.expanduser(text))
    path = typed if typed.is_absolute() else Path(os.path.expanduser(base_directory)) / typed
    return str(Path(os.path.realpath(path.parent)) / path.name) if path.name else str(path)


def read_mount_table() -> list[TableMount]:
    return [
        TableMount(device=part.device, place=part.mountpoint, fuse="fuse" in part.fstype.lower(), read_only="ro" in part.opts.split(","))
        for part in psutil.disk_partitions(all=True)
    ]


# The account and the folder in it that a mount command names: `photos:` or `photos:2026/summer`. A drive letter and a remote written out
# in full on the command line (`:s3:bucket`) are no account from the settings file.
def split_remote(spec: str) -> tuple[str, str] | None:
    name, colon, inside = spec.partition(":")
    name = name.partition(",")[0]
    if colon == "" or len(name) < 2:
        return None
    return name, inside.strip("/")


# What a mount process runs under, from its parents, nearest first. This server comes before any terminal program it was itself started from,
# so a mount this page started counts as a process of its own. One whose starter has gone is handed to the system's first process.
def _kept_by(process: psutil.Process) -> tuple[KeptBy, str]:
    try:
        parents = [(parent.pid, parent.name().lower()) for parent in process.parents()]
    except psutil.Error:
        return "other", ""
    for pid, name in parents:
        if pid == os.getpid():
            return "background", ""
        for program in SESSION_PROGRAMS:
            if program in name:
                return program, ""
    if len(parents) == 0 or parents[0][0] == 1 or parents[0][1] in ORPHAN_PARENTS:
        return "background", ""
    return "other", parents[0][1]


# Every rclone process of this account that is mounting something, read from its command line: the account comes first, the folder after it.
# A value of an option can stand where the folder is expected, so a word the system lists as a mount is taken ahead of the first one.
def read_mount_processes(table: list[TableMount]) -> list[MountProcess]:
    mounted = {entry.place for entry in table}
    found: list[MountProcess] = []
    for process in psutil.process_iter(["name"]):
        try:
            if not process.name().lower().startswith("rclone"):
                continue
            words = process.cmdline()[1:]
            since = process.create_time()
            working_folder = process.cwd()
        # A process whose working folder is gone makes psutil raise the system's own error on macOS.
        except (psutil.Error, OSError):
            continue
        start = next((index for index, word in enumerate(words) if word in MOUNT_COMMANDS), None)
        if start is None:
            continue
        plain = [word for word in words[start + 1 :] if not word.startswith("-")]
        named = split_remote(plain[0]) if plain else None
        if named is None or len(plain) < 2:
            continue
        places = [canonical_place(text=word, base_directory=working_folder) for word in plain[1:]]
        by, by_name = _kept_by(process=process)
        found.append(
            MountProcess(
                pid=process.pid, since=since, remote=named[0], inside=named[1], place=next((place for place in places if place in mounted), places[0]),
                read_only=READ_ONLY_FLAG in words, by=by, by_name=by_name,
            )
        )
    return found


# Where one account is mounted: what its mount processes say, each checked against the system's list, and what the system lists under the
# account's name with no process of this account behind it. Windows has no such list, so there a mount is up once its folder is there, which
# is how the command itself tells.
def live_mounts(name: str, table: list[TableMount], processes: list[MountProcess], system_name: str) -> list[LiveMount]:
    listed = {entry.place: entry for entry in table}
    mounts: list[LiveMount] = [
        {
            "place": process.place, "inside": process.inside,
            "mounted": process.place in listed or (system_name == "Windows" and Path(process.place).exists()),
            "read_only": process.read_only or (process.place in listed and listed[process.place].read_only),
            "by": process.by, "by_name": process.by_name, "pid": process.pid, "since": process.since,
        }
        for process in processes
        if process.remote == name
    ]
    held = {mount["place"] for mount in mounts}
    for entry in table:
        named = split_remote(entry.device) if entry.fuse else None
        if named is not None and named[0] == name and entry.place not in held:
            mounts.append({"place": entry.place, "inside": named[1], "mounted": True, "read_only": entry.read_only, "by": "unseen", "by_name": "", "pid": None, "since": None})
    return mounts


# The programs with their working folder or an open file inside a mounted folder. Only this account's programs can be asked, and Windows
# is only asked for working folders: listing open files there can wait for minutes.
def read_holders(place: str, mount_pid: int | None) -> list[Holder]:
    inside = f"""{place}{os.sep}"""
    holders: list[Holder] = []
    for process in psutil.process_iter(["name"]):
        if process.pid in (mount_pid, os.getpid()):
            continue
        try:
            paths = [process.cwd(), *([] if psutil.WINDOWS else [opened.path for opened in process.open_files()])]
            name = process.name()
        except (psutil.Error, OSError):
            continue
        if any(path == place or path.startswith(inside) for path in paths):
            holders.append({"pid": process.pid, "name": name})
    return holders
