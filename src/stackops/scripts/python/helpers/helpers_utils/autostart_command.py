import hashlib
import shutil
from pathlib import Path

from stackops.scripts.python.helpers.helpers_utils.autostart_entry import (
    NAME_GAPS,
    StartupEntryAdded,
    StartupEntryFailure,
    StartupEntryRemoved,
    add_startup_entry,
    remove_startup_entry,
    startup_entry_title,
)
from stackops.scripts.python.helpers.helpers_utils.autostart_script_constants import (
    COMMAND_SLUG_HASH_LENGTH,
    COMMAND_SLUG_MAX_PREFIX_LENGTH,
)
from stackops.utils.schemas.startup.startup_command import parse_startup_command
from stackops.utils.schemas.startup.startup_types import StartupWhen


def command_slug(command_text: str, tokens: tuple[str, ...]) -> str:
    readable_source = "-".join((Path(tokens[0]).stem, *tokens[1:]))
    prefix = NAME_GAPS.sub("-", readable_source).strip("-").lower()[:COMMAND_SLUG_MAX_PREFIX_LENGTH].rstrip("-") or "cmd"
    digest = hashlib.sha256(command_text.encode("utf-8")).hexdigest()[:COMMAND_SLUG_HASH_LENGTH]
    return f"""{prefix}-{digest}"""


def add_startup_command(command_text: str, search_path: str, when: StartupWhen) -> StartupEntryAdded | StartupEntryFailure:
    try:
        tokens = parse_startup_command(command_text=command_text)
    except ValueError as error:
        return StartupEntryFailure(reason="invalid_command", message=str(error))
    executable = tokens[0]
    candidate = str(Path(executable).expanduser()) if executable.startswith("~") else executable
    program = shutil.which(candidate, path=search_path)
    if program is None:
        return StartupEntryFailure(reason="missing_program", message=f"""{executable} is not an executable on PATH.""")
    return add_startup_entry(
        kind="command",
        title=startup_entry_title(kind="command", target=command_text),
        slug=command_slug(command_text=command_text, tokens=tokens),
        target=command_text,
        command=(program, *tokens[1:]),
        search_path=search_path,
        when=when,
    )


def remove_startup_command(command_text: str) -> StartupEntryRemoved | StartupEntryFailure:
    try:
        tokens = parse_startup_command(command_text=command_text)
    except ValueError as error:
        return StartupEntryFailure(reason="invalid_command", message=str(error))
    return remove_startup_entry(kind="command", slug=command_slug(command_text=command_text, tokens=tokens))
