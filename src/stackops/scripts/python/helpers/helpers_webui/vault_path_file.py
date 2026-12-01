import os
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.vault_path_constants import VaultPathReaders, VaultPathReading, VaultPathSchemaState, VaultPathStanding
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file
from stackops.utils.managed_files import ManagedFileSpec, managed_schema_path


# Who may open the file. `readers` is who its own permissions let in, `reach` who truly gets to it once the folders above it are counted, and
# `shield` the nearest of those folders that keeps someone out, empty when none does. `open_to_change` says the others who reach it may also
# write to it. `yours` says it belongs to the account the web UI runs as.
class VaultPathAccess(TypedDict):
    owner: str
    yours: bool
    group: str
    mode: str
    readers: VaultPathReaders
    reach: VaultPathReaders
    shield: str
    open_to_change: bool


# What stands at the place. `link` is the link on the way to it that leads nowhere, and `real` is then where that link points. Otherwise `real`
# is where the path truly ends when it passes through a link, and empty when the path is the real one. Size, date and `access` are those of the file itself, and `access` is None where permissions
# are not kept as mode bits (Windows) or there is no file.
class VaultPathFile(TypedDict):
    standing: VaultPathStanding
    link: str
    real: str
    bytes: int
    modified: float
    reading: VaultPathReading
    access: VaultPathAccess | None


class VaultPathSchema(TypedDict):
    path: str
    state: VaultPathSchemaState


def describe_file(path: Path) -> VaultPathFile:
    broken = next((step for step in (path, *path.parents) if step.is_symlink() and not step.exists()), None)
    real = path.resolve()
    leads = "" if real == path else str(real)
    if broken is not None:
        return {"standing": "broken_link", "link": str(broken), "real": str(broken.resolve()), "bytes": 0, "modified": 0.0, "reading": "none", "access": None}
    if not path.exists():
        return {"standing": "missing", "link": "", "real": leads, "bytes": 0, "modified": 0.0, "reading": "none", "access": None}
    if not path.is_file():
        return {"standing": "folder" if path.is_dir() else "other", "link": "", "real": leads, "bytes": 0, "modified": 0.0, "reading": "none", "access": None}
    status = path.stat()
    # Only whether it reads: nothing of what it holds is kept or sent.
    reading: VaultPathReading
    try:
        load_secrets_file(path)
        reading = "vault"
    except (SecretsSchemaError, UnicodeDecodeError):
        reading = "not_vault"
    except PermissionError:
        reading = "closed"
    return {
        "standing": "file", "link": "", "real": leads, "bytes": status.st_size, "modified": status.st_mtime, "reading": reading,
        "access": None if os.name == "nt" else _access(path=real, status=status),
    }


def _access(path: Path, status: os.stat_result) -> VaultPathAccess:
    mode = status.st_mode
    readers: VaultPathReaders = "everyone" if mode & 0o004 else "group" if mode & 0o040 else "owner"
    # Someone else gets to the file only through every folder above it. A member of the group passes a folder that lets the group or everyone
    # through; which group each folder belongs to is not looked at, which errs on the side of saying more people can read the file.
    closed_to_all = next((str(folder) for folder in path.parents if not folder.stat().st_mode & 0o001), "")
    closed_to_group = next((str(folder) for folder in path.parents if not folder.stat().st_mode & 0o011), "")
    reach: VaultPathReaders = "everyone" if mode & 0o004 and closed_to_all == "" else "group" if mode & 0o040 and closed_to_group == "" else "owner"
    try:
        owner, group = path.owner(), path.group()
    except KeyError:
        # An account or group that was removed leaves only its number behind.
        owner, group = str(status.st_uid), str(status.st_gid)
    return {
        "owner": owner, "yours": status.st_uid == os.getuid(), "group": group, "mode": f"""{mode & 0o777:o}""", "readers": readers, "reach": reach,
        "shield": "" if reach == readers else closed_to_all if reach == "group" else closed_to_group or closed_to_all,
        "open_to_change": (reach == "everyone" and bool(mode & 0o002)) or (reach == "group" and bool(mode & 0o020)),
    }


# The schema file a text editor reads beside a vault file, and whether it is the one this version of StackOps ships.
def describe_schema(path: Path, spec: ManagedFileSpec) -> VaultPathSchema:
    schema_path = managed_schema_path(spec=spec, data_path=path)
    state: VaultPathSchemaState = (
        "missing" if not schema_path.is_file() else "current" if schema_path.read_text(encoding="utf-8") == spec.schema_source_path.read_text(encoding="utf-8") else "stale"
    )
    return {"path": str(schema_path), "state": state}
