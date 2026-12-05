from pathlib import Path
from typing import Annotated

import typer

from stackops.utils.default_editor import DEFAULT_EDITOR_HELP
from stackops.utils.schemas.config.editor_types import Editor


def edit_data(
    path: Annotated[
        Path | None, typer.Option("--custom-path", "-p", help="Override the user configuration file path."),
    ] = None,
    editor: Annotated[Editor | None, typer.Option("--editor", "-e", help=f"Editor to open the file with. {DEFAULT_EDITOR_HELP}")] = None,
    install_lsp: Annotated[bool, typer.Option("--install-lsp", "-l", help="Install the required language server if missing (Helix only).")] = False,
) -> None:
    from stackops.utils.managed_file_cli import run_managed_file_edit

    run_managed_file_edit(kind="data", path=path, editor=editor, install_lsp=install_lsp)
