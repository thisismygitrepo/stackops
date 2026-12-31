import shutil
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.terminal_ghostty_constants import GHOSTTY_COMMAND, GHOSTTY_MACOS_APP_PATHS
from stackops.scripts.python.helpers.helpers_webui.terminal_pwsh_constants import PWSH_PROGRAM
from stackops.scripts.python.helpers.helpers_webui.terminal_starship_constants import STARSHIP_PROGRAM
from stackops.scripts.python.helpers.helpers_webui.terminal_tmux_constants import TMUX_PROGRAM
from stackops.scripts.python.helpers.helpers_webui.terminal_wezterm_settings import WEZTERM_EXECUTABLE


# Which of the programs the terminal looks style are on this machine, so the Sessions page offers a look only where there is something to
# style. Each is a lookup on the search path and nothing is run. Ghostty counts when its macOS app is there, as its sheet does.
class TerminalLooksPresent(TypedDict):
    starship: bool
    wezterm: bool
    ghostty: bool
    tmux: bool
    powershell: bool
    windows_terminal: bool


def read_terminal_looks_present(system_name: str) -> TerminalLooksPresent:
    ghostty_app = system_name == "Darwin" and any(Path(text).expanduser().is_dir() for text in GHOSTTY_MACOS_APP_PATHS)
    return {
        "starship": shutil.which(STARSHIP_PROGRAM) is not None,
        "wezterm": shutil.which(WEZTERM_EXECUTABLE) is not None,
        "ghostty": shutil.which(GHOSTTY_COMMAND) is not None or ghostty_app,
        "tmux": system_name != "Windows" and shutil.which(TMUX_PROGRAM) is not None,
        "powershell": shutil.which(PWSH_PROGRAM) is not None,
        "windows_terminal": system_name == "Windows",
    }
