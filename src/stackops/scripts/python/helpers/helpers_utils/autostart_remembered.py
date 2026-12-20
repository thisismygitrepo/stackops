import platform
import re
import socket
from dataclasses import dataclass
from pathlib import Path
from typing import cast

from stackops.profile.dotfiles_constants import ALL_OS_VALUES, OsName
from stackops.scripts.python.helpers.helpers_utils.autostart_entry import StartupEntryAdded, StartupEntryFailure, StartupEntryRemoved
from stackops.scripts.python.helpers.helpers_utils.autostart_layout import add_startup_layout, remove_startup_layout
from stackops.scripts.python.helpers.helpers_utils.autostart_script import add_startup_script, remove_startup_script
from stackops.utils.schemas.startup.startup_constants import STARTUP_FILE_VERSION, STARTUP_HOST_PATTERN, STARTUP_WHENS
from stackops.utils.schemas.startup.startup_file import read_startup_file, write_startup_file
from stackops.utils.schemas.startup.startup_types import StartupEntryConfig, StartupKind, StartupWhen
from stackops.utils.source_of_truth import DOTFILES_STARTUP_YAML_PATH, SCRIPTS_ROOT_PRIVATE


# `remembered_for` is the systems startup.yaml lists the entry for. It is empty for a script that is not in the dotfiles: that one starts
# on this machine only. `remembered_hosts` is the machines of those systems it is listed for by name, or none when it is listed for every
# machine of them.
@dataclass(frozen=True)
class StartupEntryRemembered:
    added: StartupEntryAdded
    remembered_for: tuple[OsName, ...]
    remembered_hosts: tuple[str, ...] | None


# The name startup.yaml knows what an entry starts by, or none when the dotfiles do not hold it. A script is known by its path inside the
# scripts folder of the dotfiles, the one place where a script is the same on every machine, and one kept anywhere else has no name. A
# layout is always one of the layout.yaml of the dotfiles, and is known by its own name.
def remembered_name_of(kind: StartupKind, target: str) -> str | None:
    match kind:
        case "layout":
            return target
        case "script":
            root = SCRIPTS_ROOT_PRIVATE.resolve()
            located = Path(target).parent.resolve() / Path(target).name
            return located.relative_to(root).as_posix() if located.is_relative_to(root) else None


# From now on startup.yaml lists the entry for `systems` with `when`, and with nothing else there. Without `hosts` that is every machine
# of those systems. With `hosts` it is those machines only: the other machines the file names for those systems keep what they have, and
# a listing for every machine of one of them gives way, since it cannot be kept for all machines but these. Without a `when` it stops
# listing the entry there. The file is only written when that changes what it lists, and the name's entries are then written afresh: one
# for each `when` and each set of machines, with the systems that share it.
def list_entry(kind: StartupKind, name: str, systems: tuple[OsName, ...], hosts: tuple[str, ...] | None, when: StartupWhen | None) -> None:
    entries = read_startup_file(path=DOTFILES_STARTUP_YAML_PATH)["entries"] if DOTFILES_STARTUP_YAML_PATH.is_file() else []
    # When the entry starts on each system and machine it is listed for. A machine of none is every machine of that system.
    before: dict[tuple[OsName, str | None], StartupWhen] = {
        (system, host): entry["when"] for entry in entries if entry["kind"] == kind and entry["name"] == name for system in entry["os"] for host in entry.get("hosts", [None])
    }
    after: dict[tuple[OsName, str | None], StartupWhen] = {
        (system, host): listed for (system, host), listed in before.items() if system not in systems or (hosts is not None and host is not None and host not in hosts)
    }
    if when is not None:
        after |= {(system, host): when for system in systems for host in (hosts if hosts is not None else (None,))}
    if after == before:
        return
    regrouped: list[StartupEntryConfig] = []
    for listed in STARTUP_WHENS:
        sharing: dict[tuple[str, ...] | None, list[OsName]] = {}
        for system in ALL_OS_VALUES:
            named = tuple(sorted(host for (reached, host), moment in after.items() if reached == system and moment == listed and host is not None))
            if after.get((system, None)) == listed:
                sharing.setdefault(None, []).append(system)
            elif named:
                sharing.setdefault(named, []).append(system)
        regrouped += [
            StartupEntryConfig(kind=kind, name=name, os=shared, when=listed) if named is None else StartupEntryConfig(kind=kind, name=name, os=shared, hosts=list(named), when=listed)
            for named, shared in sharing.items()
        ]
    first = next((index for index, entry in enumerate(entries) if entry["kind"] == kind and entry["name"] == name), len(entries))
    kept = [*entries[:first], *regrouped, *(entry for entry in entries[first:] if entry["kind"] != kind or entry["name"] != name)]
    write_startup_file(path=DOTFILES_STARTUP_YAML_PATH, startup_file={"version": STARTUP_FILE_VERSION, "entries": kept})


# `target` is a script's file or a layout's name. It starts on this machine, and when the dotfiles hold it, it is listed in startup.yaml
# for this system and for `other_systems`, so `apply_startup_file` starts it on the other machines the dotfiles reach. Those are every
# machine of the systems without `other_hosts`, and with them this machine and the ones they name only. What cannot hold on those
# machines is refused before anything is changed here, and so is a startup.yaml that cannot be read, which raises as `read_startup_file`
# does.
def add_and_remember(
    kind: StartupKind, target: str, search_path: str, when: StartupWhen, other_systems: tuple[OsName, ...], other_hosts: tuple[str, ...] | None
) -> StartupEntryRemembered | StartupEntryFailure:
    this = platform.system().lower()
    name = remembered_name_of(kind=kind, target=target)
    title = Path(target).name if kind == "script" else f"""Layout {target}"""
    elsewhere: tuple[OsName, ...] = tuple(system for system in ALL_OS_VALUES if system in other_systems and system != this)
    if name is None and (elsewhere or other_hosts):
        return StartupEntryFailure(
            reason="cannot_remember",
            message=f"""{title} is not in {SCRIPTS_ROOT_PRIVATE}, so no other machine has it to start. It can start on this machine only.""",
        )
    hosts = None if name is None or other_hosts is None else tuple(dict.fromkeys((socket.gethostname().partition(".")[0].lower(), *other_hosts)))
    unfit = [host for host in hosts or () if re.fullmatch(STARTUP_HOST_PATTERN, host) is None]
    if unfit:
        return StartupEntryFailure(
            reason="cannot_remember",
            message=f"""{title} cannot be listed for {", ".join(repr(host) for host in unfit)}: startup.yaml takes a machine by what `hostname` prints there, in lower case and up to the first dot, made of letters, digits, dashes and underscores.""",
        )
    beyond_linux = [system for system in elsewhere if system != "linux"]
    if when == "boot" and beyond_linux:
        return StartupEntryFailure(
            reason="boot_needs_administrator",
            message=f"""Starting with the computer can only be set up on Linux, so {title} cannot be listed for {", ".join(beyond_linux)} that way.""",
        )
    if name is not None and DOTFILES_STARTUP_YAML_PATH.is_file():
        read_startup_file(path=DOTFILES_STARTUP_YAML_PATH)
    match kind:
        case "script":
            added = add_startup_script(script_path=Path(target), search_path=search_path, when=when)
        case "layout":
            added = add_startup_layout(layout_name=target, search_path=search_path, when=when)
    match added:
        case StartupEntryFailure():
            return added
        case _:
            pass
    if name is None:
        return StartupEntryRemembered(added=added, remembered_for=(), remembered_hosts=None)
    systems = (cast(OsName, this), *elsewhere)
    list_entry(kind=kind, name=name, systems=systems, hosts=hosts, when=when)
    return StartupEntryRemembered(added=added, remembered_for=systems, remembered_hosts=hosts)


# startup.yaml stops listing for this machine what an entry started: its own name where the file names machines, and this system where
# it lists the entry for every machine of it. For an entry that was taken away by other means than `remove_and_forget`. A script that is
# not one of the dotfiles was never listed.
def forget_entry(kind: StartupKind, target: str) -> None:
    name = remembered_name_of(kind=kind, target=target)
    if name is not None:
        list_entry(kind=kind, name=name, systems=(cast(OsName, platform.system().lower()),), hosts=(socket.gethostname().partition(".")[0].lower(),), when=None)


# `name` is the script as it was added, its file name or a path to it, or the layout's name. A startup.yaml that cannot be read stops
# this before the entry is touched, raising as `read_startup_file` does.
def remove_and_forget(kind: StartupKind, name: str) -> StartupEntryRemoved | StartupEntryFailure:
    if DOTFILES_STARTUP_YAML_PATH.is_file():
        read_startup_file(path=DOTFILES_STARTUP_YAML_PATH)
    match kind:
        case "script":
            removed = remove_startup_script(script_name=name)
        case "layout":
            removed = remove_startup_layout(layout_name=name)
    match removed:
        case StartupEntryFailure():
            return removed
        case _:
            forget_entry(kind=kind, target=removed.target)
            return removed
