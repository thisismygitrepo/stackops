from typing import Final, Literal

from stackops.scripts.python.helpers.helpers_webui.constants import MACHINE_SSH_OPTIONS
from stackops.utils.constants import STACKOPS_PYTHON_VERSION

# How the command for the other machine is written. "unix" goes through `sh`, which every Unix shell hands on unchanged; "windows" is the bare
# command, a row of plain words that cmd and PowerShell read the same way.
type RemoteForm = Literal["unix", "windows"]
# What a Windows shell answers when it is sent the Unix form or a command that is not installed: cmd and both PowerShells share these words.
WINDOWS_NO_SH: Final[str] = "'sh' is not recognized"
WINDOWS_NO_STACKOPS: Final[str] = "'stackops' is not recognized"

# A web UI opened from another machine keeps running when its connection goes. It stops by itself once no page of it has been open and none of
# its tasks has been running for this long. Three days, so that what a task started on a Friday evening printed is still there on Monday
# morning; what a forgotten one costs until then is one idle process behind an access token.
MACHINE_IDLE_STOP_SECONDS: Final[float] = 72 * 3600.0
# How often it looks. An open page says that it is open at the same pace (other_machines_away.js), and the time of its last word is what
# counts: a connection to a laptop that went to sleep can look open for hours.
MACHINE_IDLE_CHECK_SECONDS: Final[float] = 30.0

# When a connection drops, this server connects again by itself: one try after each of these waits, then it leaves it to the button. Together
# they cover the two minutes a laptop takes to find its network after waking.
MACHINE_RETRY_DELAYS: Final[tuple[float, ...]] = (2.0, 5.0, 15.0, 30.0, 60.0)
# How long the page waits for a sign-in in the activity terminal, where a person types a password or a one-time code.
MACHINE_SIGN_IN_SECONDS: Final[float] = 600.0
# SSH in the activity terminal may ask its questions there; everything else is as for a connection made without one.
MACHINE_TERMINAL_SSH_OPTIONS: Final[tuple[str, ...]] = tuple(option for option in MACHINE_SSH_OPTIONS if option != "BatchMode=yes")
# While a connection is down this server answers on its port itself, so the open tab can read what is going on. One request is read this long.
STANDIN_READ_SECONDS: Final[float] = 10.0
STANDIN_HEAD_LIMIT_BYTES: Final[int] = 65536

# On the other machine: where the web UI that outlives its connection writes what it prints. Its access link is read from there by every
# later connection, so the folder and the file are the account's alone.
KEPT_FOLDER_PARTS: Final[tuple[str, ...]] = (".cache", "stackops", "webui", "kept-server")
KEPT_LOG_NAME: Final[str] = "server.log"
KEPT_LOG_LIMIT_BYTES: Final[int] = 1024 * 1024
# Under the minute the opening machine waits (MACHINE_CONNECT_SECONDS), so the reason for a slow start still reaches it.
KEPT_START_SECONDS: Final[float] = 50.0
KEPT_START_POLL_SECONDS: Final[float] = 0.5
KEPT_PROBE_SECONDS: Final[float] = 5.0
KEPT_HOLD_POLL_SECONDS: Final[float] = 2.0
# A web UI that does not answer and has not said it is stopping may be restarting in place. It is given this long to come back.
KEPT_GONE_SECONDS: Final[float] = 20.0
# What the command that holds a connection open ends with when the web UI behind it has stopped, and when it could not be started.
# The opening machine goes by the two lines below and not by these numbers alone: PowerShell as an account's shell turns every exit code
# of a command it ran into 1.
KEPT_EXIT_STOPPED: Final[int] = 86
KEPT_EXIT_NOT_STARTED: Final[int] = 87
# The line a web UI prints when it stops by its own rule or on request. The words after it are the reason, shown as they are.
KEPT_STOP_MARK: Final[str] = "StackOps web UI stopped: "
# The line that command prints when it could not start the web UI. The words after it say why.
KEPT_NOT_STARTED_MARK: Final[str] = "StackOps web UI not started: "

# The steps of `other_machines_prepare.py` for a Windows machine. The install script goes in as PowerShell's encoded command, which has no
# character that cmd or PowerShell would read as its own.
MACHINE_WINDOWS_INSTALL_SCRIPT: Final[str] = f"""$ErrorActionPreference = 'Stop'
if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {{ Invoke-RestMethod https://astral.sh/uv/install.ps1 | Invoke-Expression }}
$env:Path = "$env:USERPROFILE\\.local\\bin;$env:Path"
uv tool install --upgrade --python {STACKOPS_PYTHON_VERSION} stackops
exit $LASTEXITCODE
"""
MACHINE_WINDOWS_SHELL: Final[str] = "powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand"
# Through `stackops`, the one command a machine that got this far is known to find.
MACHINE_WINDOWS_UPDATE_COMMAND: Final[str] = "stackops devops self update"
