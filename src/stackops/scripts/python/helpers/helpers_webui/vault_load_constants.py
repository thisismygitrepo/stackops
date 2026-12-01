from typing import Final, Literal

# What a load starts: the person's own shell to type in, or one program that runs and ends.
type LoadStart = Literal["shell", "program"]
# How a value's name stands in the terminal before anything is loaded: not there, there with this very value, or there with another one.
type TerminalHolds = Literal["absent", "same", "other"]

# The name `devops vault load` itself gives the file handed to it with --custom-path.
CUSTOM_SOURCE: Final[str] = "custom-file"
LOAD_COMMAND: Final[tuple[str, ...]] = ("devops", "vault", "load")
# `stackops` as the server's own Python starts it: the console script does exactly this, and a route is not told where that script is.
STACKOPS_ENTRY: Final[str] = "from stackops.scripts.python.stackops_entry import main; main()"

MOVED_ON: Final[str] = "A vault file changed on disk after this list was read. It is being read again, so check the ticks and try once more."
GONE: Final[str] = "That secret is no longer in the vault."

# What a POSIX terminal run's script starts with when more than one `devops vault load` is needed. Each further load is run the way a shell
# runs it: it is told where to leave its handoff script (OP_PROGRAM_PATH), and the script is read into this shell, which defines the variables
# here. The folder is the one StackOps' own shell wrapper uses. A load that fails says why and ends the run; one that works stays quiet.
# The script is one line, as every run's command line has to be: the Activity panel leaves out a run's first line, which is that command.
TAKE_FUNCTION: Final[str] = (
    """take() { export OP_PROGRAM_PATH="$HOME/tmp_results/tmp_scripts/stackops/vault_load_$$_$1.sh"; shift; """
    + """said=$("$@") || { printf '%s\\n' "$said"; exit 1; }; . "$OP_PROGRAM_PATH" || exit 1; rm -f "$OP_PROGRAM_PATH"; }"""
)
SCRIPT_SEPARATOR: Final[str] = "; "
# The terminal says what it was given before its first prompt, in dimmed text. Names beyond this many are counted, not listed.
BANNER_FORMAT: Final[str] = "\\033[2m%s\\033[0m\\n"
BANNER_NAMES_SHOWN: Final[int] = 8
# Windows has no handoff inside a run, so there each further load is started by the one before it, and every step quotes the rest once more.
# Past this many the line no longer fits what Windows lets one program be started with.
WINDOWS_LINK_LIMIT: Final[int] = 8
WINDOWS_SHELLS: Final[tuple[str, ...]] = ("pwsh", "powershell")
