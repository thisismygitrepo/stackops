import os
import plistlib
import shlex
from pathlib import Path
from typing import assert_never, cast

from stackops.scripts.python.helpers.helpers_utils.autostart_script_constants import (
    COMMAND_ENTRY_PREFIX,
    COMMAND_TARGET_MARKER,
    ENTRY_PREFIX,
    LAYOUT_ENTRY_PREFIX,
    MACOS_COMMAND_LABEL_PREFIX,
    MACOS_COMMAND_TARGET_ENV,
    MACOS_LABEL_PREFIX,
    MACOS_LAYOUT_LABEL_PREFIX,
)
from stackops.utils.schemas.startup.startup_types import StartupKind


def entry_prefix_of(kind: StartupKind) -> str:
    match kind:
        case "script":
            return ENTRY_PREFIX
        case "layout":
            return LAYOUT_ENTRY_PREFIX
        case "command":
            return COMMAND_ENTRY_PREFIX
        case _:
            assert_never(kind)


def macos_label_prefix_of(kind: StartupKind) -> str:
    match kind:
        case "script":
            return MACOS_LABEL_PREFIX
        case "layout":
            return MACOS_LAYOUT_LABEL_PREFIX
        case "command":
            return MACOS_COMMAND_LABEL_PREFIX
        case _:
            assert_never(kind)


# Where the entry of the script, layout, or command called `slug` is kept: a launch agent of the account on macOS, a systemd unit of the
# account on Linux, and a file in the account's Startup folder on Windows. All three start when the person signs in, and
# `utils machine autostart` lists all three.
def entry_file_of(kind: StartupKind, slug: str, system: str) -> Path | None:
    match system:
        case "Darwin":
            return Path.home() / "Library" / "LaunchAgents" / f"""{macos_label_prefix_of(kind=kind)}{slug}.plist"""
        case "Linux":
            return Path.home() / ".config" / "systemd" / "user" / f"""{entry_prefix_of(kind=kind)}{slug}.service"""
        case "Windows":
            return Path(os.environ["APPDATA"]) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup" / f"""{entry_prefix_of(kind=kind)}{slug}.cmd"""
        case _:
            return None


def _command_target_of_entry(entry_file: Path, system: str) -> str:
    match system:
        case "Darwin":
            plist = cast(dict[str, object], plistlib.loads(entry_file.read_bytes()))
            environment = plist.get("EnvironmentVariables")
            if not isinstance(environment, dict):
                raise ValueError(f"""{entry_file} has no EnvironmentVariables mapping to read its command from.""")
            target = cast(dict[str, object], environment).get(MACOS_COMMAND_TARGET_ENV)
            if not isinstance(target, str) or target == "":
                raise ValueError(f"""{entry_file} has no {MACOS_COMMAND_TARGET_ENV} value to read its command from.""")
            return target
        case "Linux":
            prefix = f"""# {COMMAND_TARGET_MARKER}"""
            line = next((entry_line for entry_line in entry_file.read_text(encoding="utf-8").splitlines() if entry_line.startswith(prefix)), None)
            if line is None:
                raise ValueError(f"""{entry_file} has no '{prefix}' header to read its command from.""")
            return line.removeprefix(prefix)
        case _:
            prefix = f""":: {COMMAND_TARGET_MARKER}"""
            line = next((entry_line for entry_line in entry_file.read_text(encoding="utf-8").splitlines() if entry_line.startswith(prefix)), None)
            if line is None:
                raise ValueError(f"""{entry_file} has no '{prefix}' header to read its command from.""")
            return line.removeprefix(prefix)


# What an entry starts, read back out of the form `add_startup_entry` wrote it in. For a script that is its file, for a layout its name,
# and for a command the verbatim command text stored in its marker.
def target_of_entry(kind: StartupKind, entry_file: Path, system: str) -> str:
    if kind == "command":
        return _command_target_of_entry(entry_file=entry_file, system=system)
    match system:
        case "Darwin":
            return cast(list[str], plistlib.loads(entry_file.read_bytes())["ProgramArguments"])[-1]
        case "Linux":
            command = next((line for line in entry_file.read_text(encoding="utf-8").splitlines() if line.startswith("ExecStart=")), None)
            if command is None:
                raise ValueError(f"""{entry_file} has no ExecStart line to read what it starts from.""")
            return shlex.split(command.removeprefix("ExecStart="))[-1].replace("%%", "%").replace("$$", "$")
        case _:
            command = entry_file.read_text(encoding="utf-8").splitlines()[-1].replace("%%", "%")
            return shlex.split(command, posix=False)[-1].strip('"')


# Every script, layout, or command StackOps has set to start on its own for this account: what each starts, by the file of its entry.
def installed_startup_entries(kind: StartupKind, system: str) -> dict[Path, str]:
    pattern = entry_file_of(kind=kind, slug="*", system=system)
    if pattern is None or not pattern.parent.is_dir():
        return {}
    return {entry_file: target_of_entry(kind=kind, entry_file=entry_file, system=system) for entry_file in sorted(pattern.parent.glob(pattern.name))}
