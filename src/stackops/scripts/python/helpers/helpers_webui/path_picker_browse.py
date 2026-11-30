import os
import platform
import stat
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, TypedDict
from urllib.parse import unquote, urlsplit

import psutil

from stackops.scripts.python.helpers.helpers_webui.path_picker_constants import DROPPED_FOLDER_PARTS, HOME_PLACES, LISTING_LIMIT, SUGGESTION_LIMIT, VOLUME_ROOTS

type EntryKind = Literal["folder", "file", "other"]
type PickKind = Literal["any", "file", "folder"]


@dataclass(frozen=True, slots=True)
class PickerProblem:
    status: int
    message: str


class PickerEntry(TypedDict):
    name: str
    kind: EntryKind
    size: int | None
    modified: float | None
    hidden: bool
    link: bool


# One line of the list under the box: `value` is what the box then holds, and `note` says what a starting point is.
class Suggestion(TypedDict):
    value: str
    name: str
    kind: EntryKind
    size: int | None
    modified: float | None
    note: str


class Place(TypedDict):
    id: str
    label: str
    path: str


class FolderListing(TypedDict):
    path: str
    parent: str | None
    chosen: str
    missing: str
    entries: list[PickerEntry]
    truncated: bool
    problem: str


def dropped_root() -> Path:
    return Path.home().joinpath(*DROPPED_FOLDER_PARTS)


# What was typed or pasted, as a path: quotes around it, a `file://` address and a terminal's escaped spaces are all taken for the path they mean.
def clean_typed(text: str) -> str:
    typed = text.strip()
    if len(typed) > 1 and typed[0] == typed[-1] and typed[0] in "'\"":
        typed = typed[1:-1]
    if typed.startswith("file://"):
        typed = unquote(urlsplit(typed).path)
        if platform.system() == "Windows":
            typed = typed.lstrip("/")
    return typed


def resolve_typed(text: str, base_directory: str) -> Path:
    typed = Path(os.path.expanduser(clean_typed(text)))
    resolved = Path(os.path.normpath(typed if typed.is_absolute() else Path(os.path.expanduser(base_directory)) / typed))
    if not resolved.exists() and "\\ " in text and platform.system() != "Windows":
        return resolve_typed(text.replace("\\ ", " "), base_directory=base_directory)
    return resolved


def describe_entry(entry: os.DirEntry[str]) -> PickerEntry:
    try:
        found = entry.stat()
    except OSError:
        return {"name": entry.name, "kind": "other", "size": None, "modified": None, "hidden": entry.name.startswith("."), "link": entry.is_symlink()}
    flagged = bool(getattr(found, "st_flags", 0) & stat.UF_HIDDEN) or bool(getattr(found, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_HIDDEN)
    kind: EntryKind = "folder" if stat.S_ISDIR(found.st_mode) else "file" if stat.S_ISREG(found.st_mode) else "other"
    return {"name": entry.name, "kind": kind, "size": found.st_size if kind == "file" else None, "modified": found.st_mtime, "hidden": entry.name.startswith(".") or flagged, "link": entry.is_symlink()}


def read_entries(folder: Path) -> list[PickerEntry]:
    with os.scandir(folder) as found:
        return sorted((describe_entry(entry) for entry in found), key=lambda entry: (entry["kind"] != "folder", entry["name"].casefold()))


def read_volumes() -> list[Place]:
    if platform.system() == "Windows":
        return [{"id": f"""volume:{part.mountpoint}""", "label": part.mountpoint, "path": part.mountpoint} for part in psutil.disk_partitions(all=False)]
    volumes: list[Place] = [{"id": "root", "label": "This machine", "path": "/"}]
    if platform.system() == "Darwin":
        mounted = [str(child) for child in sorted(Path("/Volumes").iterdir()) if child.is_dir() and not child.is_symlink()] if Path("/Volumes").is_dir() else []
    else:
        mounted = sorted({part.mountpoint for part in psutil.disk_partitions(all=True) if part.mountpoint.startswith(VOLUME_ROOTS)})
    return [*volumes, *({"id": f"""volume:{path}""", "label": Path(path).name, "path": path} for path in mounted)]


def read_places(base_directory: str) -> list[Place]:
    home = Path.home()
    places: list[Place] = [{"id": "working", "label": "Working folder", "path": str(resolve_typed("", base_directory=base_directory))}, {"id": "home", "label": "Home", "path": str(home)}]
    places.extend({"id": place_id, "label": label, "path": str(home / name)} for place_id, label, name in HOME_PLACES if (home / name).is_dir())
    if dropped_root().is_dir():
        places.append({"id": "dropped", "label": "Dropped here", "path": str(dropped_root())})
    return [*places, *read_volumes()]


def suggest_starts(base_directory: str) -> list[Suggestion]:
    separator = "\\" if platform.system() == "Windows" else "/"
    starts: list[Suggestion] = [
        {"value": f""".{separator}""", "name": "Working folder", "kind": "folder", "size": None, "modified": None, "note": str(resolve_typed("", base_directory=base_directory))},
        {"value": f"""~{separator}""", "name": "Home", "kind": "folder", "size": None, "modified": None, "note": str(Path.home())},
    ]
    for volume in read_volumes():
        value = volume["path"] if volume["path"].endswith(separator) else f"""{volume["path"]}{separator}"""
        starts.append({"value": value, "name": volume["label"], "kind": "folder", "size": None, "modified": None, "note": volume["path"]})
    return starts


# What the box offers while it is typed in. Names that start with the typed part come first, then names that hold it anywhere. Hidden names
# are offered once the typed part starts with a dot. A pick of files still lists folders, which are the way to them.
def suggest_entries(text: str, base_directory: str, kind: PickKind) -> list[Suggestion]:
    typed = clean_typed(text)
    if typed == "":
        return suggest_starts(base_directory=base_directory)
    cut = max(typed.rfind("/"), typed.rfind(os.sep)) + 1
    shown_parent, stem = typed[:cut], typed[cut:].casefold()
    typed_parent = Path(os.path.expanduser(shown_parent))
    parent = typed_parent if typed_parent.is_absolute() else Path(os.path.expanduser(base_directory)) / typed_parent
    try:
        entries = read_entries(parent)
    except OSError:
        return []
    kept = [
        entry
        for entry in entries
        if stem in entry["name"].casefold() and (stem.startswith(".") or not entry["hidden"]) and (entry["kind"] == "folder" or (kind != "folder" and entry["kind"] == "file"))
    ]
    kept.sort(key=lambda entry: not entry["name"].casefold().startswith(stem))
    return [
        {"value": f"""{shown_parent}{entry["name"]}{"/" if entry["kind"] == "folder" else ""}""", "name": entry["name"], "kind": entry["kind"], "size": entry["size"], "modified": entry["modified"], "note": ""}
        for entry in kept[:SUGGESTION_LIMIT]
    ]


# One folder for the explorer. A path to a file opens the folder it is in with the file marked; a path to nothing opens the nearest folder
# above it that exists, and `missing` then holds what was asked for.
def list_folder(text: str, base_directory: str) -> FolderListing | PickerProblem:
    asked = resolve_typed(text, base_directory=base_directory)
    folder = asked
    chosen = ""
    if asked.is_file():
        folder, chosen = asked.parent, asked.name
    while not folder.is_dir():
        if folder.parent == folder:
            return PickerProblem(status=404, message=f"""There is no folder at {asked}.""")
        folder = folder.parent
    listing: FolderListing = {
        "path": str(folder), "parent": None if folder.parent == folder else str(folder.parent), "chosen": chosen,
        "missing": "" if asked.exists() else str(asked), "entries": [], "truncated": False, "problem": "",
    }
    try:
        entries = read_entries(folder)
    except PermissionError:
        listing["problem"] = "This folder cannot be read: the system did not allow it."
        return listing
    except OSError as error:
        listing["problem"] = f"""This folder cannot be read: {error.strerror or error}."""
        return listing
    listing["entries"] = entries[:LISTING_LIMIT]
    listing["truncated"] = len(entries) > LISTING_LIMIT
    return listing
