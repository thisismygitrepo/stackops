from typing import Final

from stackops.utils.schemas.config.editor_types import Editor
from stackops.utils.source_of_truth import DOTFILES_STACKOPS_CONFIG_PATH, read_stackops_config

BUILTIN_DEFAULT_EDITOR: Final[Editor] = "hx"
DEFAULT_EDITOR_HELP: Final[str] = f"Defaults to `default_editor` in {DOTFILES_STACKOPS_CONFIG_PATH}, else {BUILTIN_DEFAULT_EDITOR}."


def resolve_editor(editor: Editor | None) -> Editor:
    if editor is not None:
        return editor
    if not DOTFILES_STACKOPS_CONFIG_PATH.exists():
        return BUILTIN_DEFAULT_EDITOR
    return read_stackops_config().get("default_editor", BUILTIN_DEFAULT_EDITOR)
