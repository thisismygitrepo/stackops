import re
from typing import Final

TMUX_PROGRAM: Final[str] = "tmux"
# tmux answers in a few milliseconds. One that takes this long is reported as a failure, so the page is never left waiting.
TMUX_ANSWER_TIMEOUT_SECONDS: Final[float] = 5.0
# The two files Oh My Tmux is made of, side by side in its folder: the one tmux is linked to, and the look it starts from.
TMUX_FRAMEWORK_FILES: Final[tuple[str, str]] = (".tmux.conf", ".tmux.conf.local")
# The options a colour preset writes, by the colour's place in the preset, counted from 1.
TMUX_COLOUR_OPTION: Final[str] = "tmux_conf_theme_colour_{place}"
# A line of the look's file that sets an Oh My Tmux option: the test the command uses to find the line it rewrites, for any option's name.
TMUX_OPTION_LINE: Final[re.Pattern[str]] = re.compile(r"^\s*(tmux_conf_[A-Za-z0-9_]*)=(.*)$")
TMUX_DOUBLE_QUOTED: Final[re.Pattern[str]] = re.compile(r'"((?:[^"\\]|\\.)*)"')
# Inside double quotes the shell still reads a dollar sign or a backtick that has no backslash in front of it.
TMUX_SHELL_READS: Final[re.Pattern[str]] = re.compile(r"(?<!\\)(?:\\\\)*[$`]")
TMUX_ESCAPED_CHARACTER: Final[re.Pattern[str]] = re.compile(r'\\([\\"$`])')
# What makes a value without quotes more than plain text to the shell.
TMUX_BARE_SPECIALS: Final[str] = "$`\\\"'"
