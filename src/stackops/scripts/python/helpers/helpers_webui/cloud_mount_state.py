import platform
from configparser import ConfigParser
from pathlib import Path

from stackops.scripts.python.helpers.helpers_cloud.cloud_mount import get_rclone_config
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_constants import (
    CONFIG_FILE_UNIX,
    CONFIG_FILE_WINDOWS,
    DEFAULT_MOUNT_ROOT,
    ENCRYPTED_MARK,
    ENCRYPTED_MARK_WITHIN,
    WRAPPER_KINDS,
)
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_live import live_mounts, read_mount_processes, read_mount_table
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_model import CloudRemote, MountProblem, MountState
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_needs import read_mount_needs


def config_file() -> Path:
    return Path.home() / (CONFIG_FILE_WINDOWS if platform.system() == "Windows" else CONFIG_FILE_UNIX)


# The cloud accounts as the command reads them, or why it could not. A settings file that is not there yet means no account was ever added.
# One that rclone keeps locked with a password is not plain text, which is all the command reads.
def read_accounts() -> ConfigParser | MountProblem | None:
    path = config_file()
    if not path.is_file():
        return None
    try:
        return get_rclone_config()
    except ValueError as error:
        try:
            locked = ENCRYPTED_MARK in path.read_text(encoding="utf-8", errors="replace")[:ENCRYPTED_MARK_WITHIN]
        except OSError:
            locked = False
        lines = [line.strip() for line in str(error).splitlines() if line.strip()]
        detail = "It is locked with a password, and the command reads it as plain text." if locked else lines[0].rpartition(": ")[2] if lines else ""
        return MountProblem(status=409, message="rclone's settings file could not be read.", detail=detail, hint="", log="")


# Only what names an account leaves the server: its service, what a view onto another account points at, and who runs an S3 store. Its
# keys, tokens and passwords stay in the file.
def _describe(name: str, accounts: ConfigParser) -> tuple[str, str, str]:
    section = accounts[name]
    kind = section.get("type", fallback="", raw=True).strip().lower()
    over = section.get("remote", fallback="", raw=True).strip() if kind in WRAPPER_KINDS else ""
    return kind, over, section.get("provider", fallback="", raw=True).strip() if kind == "s3" else ""


# The cloud accounts with where each is mounted now and what keeps it there, or None when no account was ever added. The mounts are read
# from the system's own list and from the processes that hold them, never from what this page started earlier.
def read_remotes(system_name: str) -> list[CloudRemote] | MountProblem | None:
    accounts = read_accounts()
    match accounts:
        case None | MountProblem():
            return accounts
        case _:
            table = read_mount_table()
            processes = read_mount_processes(table=table)
    remotes: list[CloudRemote] = []
    for name in accounts.sections():
        kind, over, provider = _describe(name=name, accounts=accounts)
        remotes.append(
            {
                "name": name, "kind": kind, "over": over, "provider": provider, "usual_place": str(Path(DEFAULT_MOUNT_ROOT).expanduser() / name),
                "mounts": live_mounts(name=name, table=table, processes=processes, system_name=system_name),
            }
        )
    return remotes


# What the page shows on arrival: what a mount needs here, and the cloud accounts with their mounts.
def read_mount_state() -> MountState:
    system_name = platform.system()
    state: MountState = {
        "system": system_name, "needs": read_mount_needs(system_name=system_name), "config": "ok", "config_path": str(config_file()), "config_detail": "",
        "default_root": str(Path(DEFAULT_MOUNT_ROOT).expanduser()), "remotes": [],
    }
    remotes = read_remotes(system_name=system_name)
    match remotes:
        case None:
            return {**state, "config": "missing"}
        case MountProblem():
            return {**state, "config": "unreadable", "config_detail": remotes.detail}
        case _:
            return {**state, "remotes": remotes}
