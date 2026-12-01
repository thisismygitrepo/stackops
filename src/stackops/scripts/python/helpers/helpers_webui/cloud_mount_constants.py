from typing import Final, Literal

# Where the command puts a mount when no destination is named, the flags it mounts with and the session it keeps mounts in (`cloud_mount.py`).
# The command builds all three inline, so they are repeated here for the page, which starts a background mount in the server process.
DEFAULT_MOUNT_ROOT: Final[str] = "~/data/rclone"
MOUNT_FLAGS: Final[tuple[str, ...]] = ("--vfs-cache-mode", "full", "--file-perms=0777")
SESSION_NAME: Final[str] = "cloud-mount"
MOUNT_TIMEOUT_SECONDS: Final[float] = 30.0
# rclone's own flag for a mount that cannot change the cloud. The command has no option for it; the page adds it to a background mount.
READ_ONLY_FLAG: Final[str] = "--read-only"

# The settings file the command reads the cloud accounts from, under the home folder.
CONFIG_FILE_WINDOWS: Final[str] = "AppData/Roaming/rclone/rclone.conf"
CONFIG_FILE_UNIX: Final[str] = ".config/rclone/rclone.conf"
# How a settings file that rclone keeps locked with a password begins.
ENCRYPTED_MARK: Final[str] = "RCLONE_ENCRYPT_V"
ENCRYPTED_MARK_WITHIN: Final[int] = 400
# A cloud account that is a view onto another one, or onto a folder: its `remote` line says which, and holds no secret.
WRAPPER_KINDS: Final[frozenset[str]] = frozenset({"alias", "crypt", "chunker", "hasher", "compress"})

# The rclone commands that mount: `mount`, its older name, and the one that needs no FUSE layer.
MOUNT_COMMANDS: Final[frozenset[str]] = frozenset({"mount", "cmount", "nfsmount"})
# Programs a mount can run under, as they appear among the mount's parent processes, and the ones a process left on its own ends up under.
SESSION_PROGRAMS: Final[tuple[Literal["tmux", "tuios", "mprocs"], ...]] = ("tmux", "tuios", "mprocs")
ORPHAN_PARENTS: Final[frozenset[str]] = frozenset({"launchd", "systemd", "init"})

MACFUSE_PATHS: Final[tuple[str, ...]] = ("/Library/Filesystems/macfuse.fs", "/Library/Filesystems/osxfuse.fs")
FUSE_T_PATHS: Final[tuple[str, ...]] = ("/Library/Application Support/fuse-t", "/usr/local/lib/libfuse-t.dylib")
WINFSP_FOLDER: Final[str] = "WinFsp/bin"
LINUX_INSTALLERS: Final[tuple[str, ...]] = ("apt-get", "dnf", "pacman", "zypper", "apk")

PROGRAM_ANSWER_SECONDS: Final[float] = 5.0
UNMOUNT_WAIT_SECONDS: Final[float] = 20.0
UNMOUNT_POLL_SECONDS: Final[float] = 0.2
FOLDER_COUNT_LIMIT: Final[int] = 200
LOG_TAIL_LINES: Final[int] = 4
LOG_LINE_LIMIT: Final[int] = 400
