from typing import Final, Literal


SECOND_BRAIN_ENVIRONMENT_VARIABLE: Final[str] = "STACKOPS_SECOND_BRAIN"
DEFAULT_SECOND_BRAIN_PARTS: Final[tuple[str, ...]] = ("code", "agents", "second-brain")
SECOND_BRAIN_PATH_HELP: Final[str] = "Second Brain folder. Defaults to $STACKOPS_SECOND_BRAIN, else ~/code/agents/second-brain."

BUNDLE_PACKAGE: Final[str] = "stackops.scripts.python"
BUNDLE_FOLDER: Final[str] = "second-brain"
BLOCK_FILE: Final[str] = "AGENTS.md"
BLOCK_BEGIN: Final[str] = "<!-- stackops:begin -->"
BLOCK_END: Final[str] = "<!-- stackops:end -->"
OWN_HEADING: Final[str] = "# My own instructions"
BESIDE_MARK: Final[str] = ".stackops-new"
RECORD_PARTS: Final[tuple[str, ...]] = (".stackops", "second-brain.json")
RECORD_KEYS: Final[frozenset[str]] = frozenset({"layout", "stackops", "files"})

LAYOUT: Final[int] = 2
LAYOUT_WITHOUT_RECORD: Final[int] = 1

type ITEM_STATE = Literal["missing", "current", "behind", "edited", "conflict", "unmarked", "damaged"]
type ITEM_ACTION = Literal["created", "updated", "adopted", "added", "kept", "offered", "overwritten", "unchanged", "refused"]
type MIGRATION_ACTION = Literal["converted", "nothing", "failed"]
STATES_A_RUN_CHANGES: Final[frozenset[ITEM_STATE]] = frozenset({"missing", "behind", "conflict", "unmarked"})
ACTION_WORDS: Final[dict[ITEM_ACTION, str]] = {
    "created": "created",
    "updated": "updated to the shipped text",
    "adopted": "StackOps part marked and updated",
    "added": "StackOps part added above your text",
    "kept": "kept, you changed it",
    "offered": "kept, the shipped text is beside it",
    "overwritten": "replaced with the shipped text",
    "unchanged": "up to date",
    "refused": "left alone, its markers are damaged",
}
CHECK_ACTION_WORDS: Final[dict[ITEM_ACTION, str]] = {
    "created": "would be created",
    "updated": "would be updated to the shipped text",
    "adopted": "its StackOps part would be marked and updated",
    "added": "the StackOps part would be added above your text",
    "kept": "would be kept, you changed it",
    "offered": "would be kept, with the shipped text beside it",
    "overwritten": "would be replaced with the shipped text",
    "unchanged": "up to date",
    "refused": "would be left alone, its markers are damaged",
}
ACTIONS_THAT_NEED_THE_PERSON: Final[frozenset[ITEM_ACTION]] = frozenset({"kept", "offered", "added", "refused"})
