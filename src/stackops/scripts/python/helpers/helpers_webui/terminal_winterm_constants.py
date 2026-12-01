from typing import Final, Literal

# What the settings file says about the colour scheme every profile starts from: none set, one name, a pair that follows the system's light
# and dark appearance, or not known because the file could not be read here.
type WindowsTerminalInUse = Literal["none", "scheme", "pair", "unknown"]

WINDOWS_TERMINAL_APP_DATA_VARIABLE: Final[str] = "LOCALAPPDATA"
# Where the command looks for the settings file, in its own order, under the folder the variable above names. It uses the first that exists.
WINDOWS_TERMINAL_SETTINGS_PLACES: Final[tuple[tuple[str, ...], ...]] = (
    ("Packages", "Microsoft.WindowsTerminal_8wekyb3d8bbwe", "LocalState", "settings.json"),
    ("Packages", "Microsoft.WindowsTerminalPreview_8wekyb3d8bbwe", "LocalState", "settings.json"),
    ("Microsoft", "Windows Terminal", "settings.json"),
)
# The command runs its script with the first of these that is installed.
WINDOWS_TERMINAL_SHELLS: Final[tuple[str, ...]] = ("pwsh", "powershell")
