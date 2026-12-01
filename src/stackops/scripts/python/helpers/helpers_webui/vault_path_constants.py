from typing import Final, Literal

# What stands at the place a vault file belongs: the file, nothing, a link on the way that leads nowhere, a folder, or something else.
type VaultPathStanding = Literal["file", "missing", "broken_link", "folder", "other"]
# Whether the file there reads as a vault file. `closed` is a file this account is not allowed to open, `none` a place with no file to read.
type VaultPathReading = Literal["vault", "not_vault", "closed", "none"]
type VaultPathReaders = Literal["owner", "group", "everyone"]
# `exposed` is a file inside a repository that git neither keeps nor leaves out, so the next commit of everything would take it.
type VaultPathGitState = Literal["outside", "ignored", "exposed", "tracked", "unknown"]
type VaultPathSchemaState = Literal["current", "stale", "missing"]
type VaultPathBaseKind = Literal["repository", "workspace", "none", "gone"]
type VaultPathBackupList = Literal["read", "none", "unreadable"]

# The name a place of the person's own choosing goes by, as the command names it.
CUSTOM_PLACE: Final[str] = "custom-file"

# What a sync program leaves in the top folder it keeps in step with its service.
SYNC_MARKERS: Final[dict[str, str]] = {
    ".dropbox.cache": "Dropbox",
    ".stfolder": "Syncthing",
    ".nextcloudsync.log": "Nextcloud",
    ".owncloudsync.log": "ownCloud",
}
# Where macOS keeps the folders of its cloud services, under the home folder. One folder per service sits inside the second.
MACOS_ICLOUD_FOLDER: Final[str] = "Library/Mobile Documents"
MACOS_CLOUD_STORAGE_FOLDER: Final[str] = "Library/CloudStorage"
# A folder in there is named after its service and the account, as in `OneDrive-Personal`.
MACOS_CLOUD_SERVICES: Final[dict[str, str]] = {"OneDrive": "OneDrive", "GoogleDrive": "Google Drive", "Dropbox": "Dropbox", "Box": "Box", "ProtonDrive": "Proton Drive"}
