import re
from typing import Final, Literal

# What PowerShell's profile says about the prompt: no Oh My Posh line at all, a line that names no theme (Oh My Posh then draws its own
# look), a theme from the themes folder, a settings file kept somewhere else, or a profile that could not be read.
type PwshPromptInUse = Literal["none", "builtin", "theme", "own", "unreadable"]

# The command only runs with PowerShell 7 and later, which is this program. Windows PowerShell (`powershell`) is not enough for it.
PWSH_PROGRAM: Final[str] = "pwsh"
OH_MY_POSH_PROGRAM: Final[str] = "oh-my-posh"
# The program the command's picker shows its list with.
PWSH_PICKER_TOOL: Final[str] = "fzf"
# PowerShell takes most of a second to start. One that has not answered by now is reported as a failure.
PWSH_ANSWER_TIMEOUT_SECONDS: Final[float] = 20.0
# Asked once per server: the version, and the profile the command writes the theme into.
PWSH_FACTS_SCRIPT: Final[str] = "$PSVersionTable.PSVersion.ToString(); $PROFILE"
# Where the command looks for themes, in its own order: the folder this variable names, then Oh My Posh's folder under this one on Windows.
PWSH_THEMES_VARIABLE: Final[str] = "POSH_THEMES_PATH"
PWSH_LOCAL_APP_DATA_VARIABLE: Final[str] = "LOCALAPPDATA"
PWSH_THEMES_UNDER_APP_DATA: Final[tuple[str, ...]] = ("Programs", "oh-my-posh", "themes")
PWSH_THEME_FILE_ENDING: Final[str] = ".omp.json"
# The line the command looks for in the profile and rewrites, word for word, and the settings file such a line names.
PWSH_PROMPT_LINE: Final[re.Pattern[str]] = re.compile(r"oh-my-posh init pwsh[^\r\n]*")
PWSH_PROMPT_SETTINGS: Final[re.Pattern[str]] = re.compile(r"""--config(?:\s+|=)(?:'((?:[^']|'')*)'|"([^"]*)"|(\S+))""")
