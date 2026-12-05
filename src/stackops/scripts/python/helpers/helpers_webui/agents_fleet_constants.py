from pathlib import Path
from typing import Final, Literal

# The Running view of the Agents page can list the agents of other machines beside this one's. A machine is read with one command over SSH,
# and only after a person switched it on for the view. SSH signs in with the keys the person already has or fails at once: this server has
# no terminal to answer a question in. The other options undo what a person's SSH settings may hold for a host and what a read must not
# do: join or leave behind a shared connection, run a preset command in place of the one given, open the host's port forwards a second
# time, run a local command, or rewrite the known hosts file.
FLEET_CONNECT_SECONDS: Final[int] = 10
FLEET_SSH_OPTIONS: Final[tuple[str, ...]] = (
    "BatchMode=yes",
    f"ConnectTimeout={FLEET_CONNECT_SECONDS}",
    "ServerAliveInterval=15",
    "ServerAliveCountMax=3",
    "ControlPath=none",
    "RemoteCommand=none",
    "ClearAllForwardings=yes",
    "PermitLocalCommand=no",
    "UpdateHostKeys=no",
)
# What is run there, as plain words with nothing a shell reads as its own, so bash, zsh, PowerShell and cmd all take it.
FLEET_PROGRAM: Final[str] = "stackops"
FLEET_STATUS_WORDS: Final[tuple[str, ...]] = ("agents", "status", "--json")
FLEET_ASK_WORDS: Final[tuple[str, ...]] = ("agents", "status", "--btw", "--json")
# A command over SSH gets a bare PATH, without what the shell profile adds, so a POSIX shell can answer "command not found" (exit code 127)
# for a StackOps that is installed. The same words are then sent once more through `sh` with the folders StackOps and the tools it calls are
# installed in, the way the machine switcher starts the web UI there. Single quotes around it and none inside.
FLEET_NOT_FOUND_EXIT: Final[int] = 127
FLEET_REMOTE_PATH: Final[str] = "$HOME/.local/bin:$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
# How PowerShell and cmd say that they found no such program. Neither uses exit code 127 for it.
FLEET_NOT_FOUND_WORDS: Final[str] = "is not recognized as"
# How a StackOps that has no `agents status --json` answers: the command line parser's own exit code and words.
FLEET_USAGE_EXIT: Final[int] = 2
FLEET_USAGE_WORDS: Final[tuple[str, ...]] = ("No such option", "No such command")
# SSH's own exit code for a connection it could not make, and its words when the machine wants an answer this server cannot give.
FLEET_SSH_FAILED_EXIT: Final[int] = 255
FLEET_SIGN_IN_WORDS: Final[tuple[str, ...]] = ("Permission denied", "Host key verification failed", "Too many authentication failures", "REMOTE HOST IDENTIFICATION HAS CHANGED")

# Signing in and listing together. The list alone takes a few seconds on a machine with many agents.
FLEET_READ_SECONDS: Final[float] = 45.0
# A side question runs a model turn in a copy of the conversation; the command there gives each one five minutes.
FLEET_ASK_SECONDS: Final[float] = 420.0
# An answer this young is given again without a new connection, so a view that refreshes after every finished task does not connect each time.
FLEET_KEPT_SECONDS: Final[float] = 15.0
FLEET_SAID_LINES: Final[int] = 3
# The machines switched on for the view, as a list of their names in the SSH config.
FLEET_SHOWN_FILE: Final[Path] = Path.home() / ".local" / "state" / "stackops" / "agents_fleet_machines.json"
# A session or pane as it may be written on the other machine's command line: no space, quote or sign that one of the four shells reads.
FLEET_PLAIN_WORD: Final[str] = r"[A-Za-z0-9][A-Za-z0-9._:@+=,/-]*"
FLEET_BACKENDS: Final[frozenset[str]] = frozenset({"tuios", "herdr", "aoe", "t3"})

# How a machine stands in the view. `read`: it answered with its agents. `press`: its SSH settings use a proxy command, so it is read
# only when the person presses its button, and they have not yet. `sign_in`: SSH wanted a password, a passphrase or a host key accepted.
# `missing`: no StackOps answered there. `old`: its StackOps has no `agents status --json`. `slow`: no answer in time. `unreachable`:
# SSH could not connect. `failed`: StackOps there ran and could not list its agents, or answered with something else.
type FleetState = Literal["read", "press", "unreachable", "sign_in", "missing", "old", "slow", "failed"]
