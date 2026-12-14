from typing import Final, Literal, TypeAlias

RoutineKind: TypeAlias = Literal["prompt", "script", "layout"]
# Where the workflow folder stands: linked to its copy in the dotfiles, a folder of this machine only, missing here while the dotfiles
# hold a copy, or nowhere yet.
FolderStanding: TypeAlias = Literal["linked", "local", "stored", "absent"]

DAGU_PROGRAM: Final = "dagu"
# The entry of the bundled dotfiles catalog that names Dagu's workflow folder and where the dotfiles keep it.
DAGU_MAPPER_GROUP: Final = "dagu"
DAGU_MAPPER_ENTRY: Final = "dags"
# The Dagu commands that run workflows when their time comes. A Dagu started any other way runs none by itself.
DAGU_SCHEDULER_COMMANDS: Final[frozenset[str]] = frozenset({"start-all", "scheduler"})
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
