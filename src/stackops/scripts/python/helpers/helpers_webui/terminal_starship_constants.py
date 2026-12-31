from typing import Final

STARSHIP_PROGRAM: Final[str] = "starship"
STARSHIP_SETTINGS_FILE_NAME: Final[str] = "starship.toml"
# The programs the command's picker can show its list with, in the order it looks for them.
STARSHIP_PICKER_TOOLS: Final[tuple[str, ...]] = ("tv", "fzf")
STARSHIP_ANSWER_TIMEOUT_SECONDS: Final[float] = 10.0
# How wide a terminal a preset's prompt is drawn for, and how many presets are drawn side by side.
STARSHIP_PREVIEW_WIDTH: Final[int] = 64
STARSHIP_PREVIEW_WORKERS: Final[int] = 4
# The sixteen colours a terminal names, for a prompt that leaves the choice to the terminal: the ones the web UI's own console uses.
STARSHIP_PREVIEW_COLOURS: Final[tuple[str, ...]] = (
    "#3b4252", "#f0527a", "#12c99b", "#f5a524", "#1ea7fd", "#b48ef7", "#35c6d4", "#d8dee9",
    "#6c7197", "#ff6e91", "#3fe0b5", "#ffc14d", "#5cc0ff", "#c9adff", "#62dcea", "#ffffff",
)
# The six steps of each of red, green and blue in the 216 colours a terminal counts from 16.
STARSHIP_PREVIEW_CUBE: Final[tuple[int, ...]] = (0, 95, 135, 175, 215, 255)
