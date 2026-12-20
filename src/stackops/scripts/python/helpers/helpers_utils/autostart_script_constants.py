from pathlib import Path
from typing import Final

LAUNCHCTL: Final[str] = "/bin/launchctl"
# What a startup script's entry is called, ahead of the script's own name: the unit on Linux and the file in the Startup folder on Windows.
ENTRY_PREFIX: Final[str] = "stackops-autostart-"
# The same on macOS, where a launch agent is named back to front.
MACOS_LABEL_PREFIX: Final[str] = "com.stackops.autostart."
# What the entry of a layout that is launched on its own is called, ahead of the layout's name. No script's entry can start this way.
LAYOUT_ENTRY_PREFIX: Final[str] = "stackops-autolayout-"
MACOS_LAYOUT_LABEL_PREFIX: Final[str] = "com.stackops.autolayout."
# What the entry of a direct command is called, ahead of its slug.
COMMAND_ENTRY_PREFIX: Final[str] = "stackops-autocommand-"
MACOS_COMMAND_LABEL_PREFIX: Final[str] = "com.stackops.autocommand."
COMMAND_TARGET_MARKER: Final[str] = "stackops-target: "
MACOS_COMMAND_TARGET_ENV: Final[str] = "STACKOPS_STARTUP_TARGET"
COMMAND_SLUG_MAX_PREFIX_LENGTH: Final[int] = 40
COMMAND_SLUG_HASH_LENGTH: Final[int] = 8
# An account named here has its services started with the computer and kept after it signs out (lingering), so they wait for no sign-in.
LINGERING_ACCOUNTS_FOLDER: Final[Path] = Path("/var/lib/systemd/linger")
# What a person calls each system `platform.system()` names.
SYSTEM_NAMES: Final[dict[str, str]] = {"Darwin": "macOS", "Linux": "Linux", "Windows": "Windows"}
