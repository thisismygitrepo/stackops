import os
import platform
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_cloud.backup_config import USER_BACKUP_PATH, BackupConfig, load_backup_config_file, os_applies, resolve_backup_local_path
from stackops.scripts.python.helpers.helpers_webui.vault_path_constants import (
    MACOS_CLOUD_SERVICES,
    MACOS_CLOUD_STORAGE_FOLDER,
    MACOS_ICLOUD_FOLDER,
    SYNC_MARKERS,
    VaultPathBackupList,
)


# An entry of the person's backup list that covers the file, as `group.item`, and whether the backup encrypts what it sends.
class VaultPathBackup(TypedDict):
    entry: str
    encrypted: bool


# Where else the file goes, as far as this machine shows it. `synced_by` is the service that keeps `synced_folder` in step with its cloud,
# and both are empty when no such folder is recognised above the file. `backup` is the entry of the backup list that covers it.
class VaultPathCopies(TypedDict):
    synced_by: str
    synced_folder: str
    backup: VaultPathBackup | None
    backup_list: VaultPathBackupList


# The person's backup list, read once for all the places of one view. A list that cannot be read is told apart from one that is not there.
def read_backup_list() -> tuple[VaultPathBackupList, BackupConfig]:
    try:
        config = load_backup_config_file(USER_BACKUP_PATH.expanduser(), empty_as_config=True)
    except ValueError:
        return "unreadable", {}
    return ("none", {}) if config is None else ("read", config)


# `path` is the place a vault file belongs; what is looked at is the file it leads to and the folders above that.
def describe_copies(path: Path, backup_list: VaultPathBackupList, backups: BackupConfig) -> VaultPathCopies:
    real = path.resolve()
    synced_by, synced_folder = _synced(real)
    system_name = platform.system()
    backup = next(
        (
            VaultPathBackup(entry=f"""{group_name}.{item_name}""", encrypted=item["encryption"] is not None)
            for group_name, group in backups.items()
            for item_name, item in group.items()
            if os_applies(item["os"], system_name) and real.is_relative_to(resolve_backup_local_path(item).resolve())
        ),
        None,
    )
    return {"synced_by": synced_by, "synced_folder": synced_folder, "backup": backup, "backup_list": backup_list}


def _synced(real: Path) -> tuple[str, str]:
    home = Path.home().resolve()
    icloud = home / MACOS_ICLOUD_FOLDER
    if real.is_relative_to(icloud):
        return "iCloud Drive", str(icloud)
    cloud_storage = home / MACOS_CLOUD_STORAGE_FOLDER
    if real.is_relative_to(cloud_storage) and len(real.relative_to(cloud_storage).parts) > 1:
        folder = cloud_storage / real.relative_to(cloud_storage).parts[0]
        return MACOS_CLOUD_SERVICES.get(folder.name.partition("-")[0], folder.name), str(folder)
    # Windows names the OneDrive folder of the signed-in account in the environment.
    one_drive = os.environ.get("OneDrive", "") if os.name == "nt" else ""
    if one_drive != "" and real.is_relative_to(Path(one_drive).resolve()):
        return "OneDrive", str(Path(one_drive).resolve())
    for folder in real.parents:
        for marker, service in SYNC_MARKERS.items():
            if (folder / marker).exists():
                return service, str(folder)
    return "", ""
