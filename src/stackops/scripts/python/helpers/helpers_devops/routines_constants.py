from typing import Final, Literal, TypeAlias

RoutineKind: TypeAlias = Literal["prompt", "script", "layout"]
ROUTINE_KINDS: Final[tuple[RoutineKind, ...]] = ("prompt", "script", "layout")
# Where the workflow folder stands: linked to its copy in the dotfiles, a folder of this machine only, missing here while the dotfiles
# hold a copy, or nowhere yet.
FolderStanding: TypeAlias = Literal["linked", "local", "stored", "absent"]
# Where a routine runs: kept to this machine or to another one by the guard a starter carries, on every machine that reads its file, or
# under conditions of its own that StackOps does not read.
RoutineReach: TypeAlias = Literal["this_machine", "another_machine", "every_machine", "own_conditions"]

DAGU_PROGRAM: Final = "dagu"
# The entry of the bundled dotfiles catalog that names Dagu's workflow folder and where the dotfiles keep it.
DAGU_MAPPER_GROUP: Final = "dagu"
DAGU_MAPPER_ENTRY: Final = "dags"
# The catalog entry of Dagu's own settings file, which names where its web page is served when that is not the default.
DAGU_SETTINGS_MAPPER_ENTRY: Final = "config"
DAGU_DEFAULT_HOST: Final = "127.0.0.1"
DAGU_DEFAULT_PORT: Final = 8080
# The Dagu commands that run workflows when their time comes. A Dagu started any other way runs none by itself.
DAGU_SCHEDULER_COMMANDS: Final[frozenset[str]] = frozenset({"start-all", "scheduler"})
# The Dagu commands that serve its web page, where runs and their history are shown.
DAGU_WEB_COMMANDS: Final[frozenset[str]] = frozenset({"start-all", "server"})
# What a starter's guard expects of `hostname`: the machine's name, alone or followed by a domain.
MACHINE_GUARD_EVAL: Final = "`hostname`"
MACHINE_GUARD_EXPECTED_PATTERN: Final = r"re:\^(?P<machine>[A-Za-z0-9_-]+)\(\\\.\.\*\)\?\$"
# Dagu fills an empty workflow folder with examples the first time any of its commands runs, unless told not to.
DAGU_QUIET_ENVIRONMENT: Final[dict[str, str]] = {"DAGU_SKIP_EXAMPLES": "true"}
WORKFLOW_SUFFIXES: Final[frozenset[str]] = frozenset({".yaml", ".yml"})
# What Dagu takes as a workflow's name.
WORKFLOW_NAME_PATTERN: Final = r"[A-Za-z0-9_.-]{1,40}"
# A machine name that can go into a starter file's guard as it is.
MACHINE_NAME_PATTERN: Final = r"[A-Za-z0-9_-]+"
ROUTINE_TIMEOUT_SECONDS: Final = 1800

SETUP_COMMAND: Final = "devops routines setup"
COLLECT_COMMAND: Final = "devops config dotfiles collect --which dagu"
SYNC_COMMAND: Final = "devops config dotfiles sync down --source user --which dagu"
START_HINT: Final = (
    "StackOps does not start Dagu or keep it running. Start it with `dagu start-all`. How it starts by itself is yours to choose: "
    "an entry in your startup.yaml (`utils machine autostart-add`), a service of your operating system, or anything else."
)
ROUTINES_HELP: Final = (
    "Routines and workflows: scripts, prompts and layouts that run on a schedule. Dagu runs them, and StackOps is only a front for it: "
    "these commands install Dagu, show how it stands and write starter workflow files. Running, stopping, history and the web page are "
    "Dagu's own (`dagu --help`). StackOps does not start Dagu or keep it running: that is yours to set up, through your startup.yaml, "
    "a service of your operating system, or by hand."
)
