import os
import shutil
import subprocess
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Final, TypedDict

from stackops.scripts.python.helpers.helpers_webui.path_picker_browse import Place, Suggestion, clean_typed, resolve_typed
from stackops.scripts.python.helpers.helpers_webui.path_picker_constants import FREQUENT_KEPT_SECONDS, FREQUENT_PLACES, FREQUENT_PROGRAM, FREQUENT_READ_SECONDS, FREQUENT_SUGGESTED


# A folder this machine's shells go to often. `score` is zoxide's own number: every visit adds to it and it fades as the visits get old, so it
# ranks the folders and is not a plain count of visits.
class Frequent(TypedDict):
    path: str
    label: str
    score: float


# A line of the list under the box that stands for a folder visited often, wherever on the machine it is.
class FrequentSuggestion(Suggestion):
    score: float


@dataclass(slots=True)
class _Kept:
    read_at: float | None
    folders: list[Frequent]


_KEPT: Final[_Kept] = _Kept(read_at=None, folders=[])


# The folders zoxide knows that still exist, most visited first. Empty on a machine without zoxide, or when it does not answer.
def read_frequent() -> list[Frequent]:
    now = time.monotonic()
    if _KEPT.read_at is not None and now - _KEPT.read_at < FREQUENT_KEPT_SECONDS:
        return _KEPT.folders
    program = shutil.which(FREQUENT_PROGRAM)
    listed = ""
    if program is not None:
        try:
            listed = subprocess.run([program, "query", "--list", "--score"], capture_output=True, text=True, timeout=FREQUENT_READ_SECONDS, check=False).stdout
        except (OSError, subprocess.TimeoutExpired):
            listed = ""
    folders: list[Frequent] = []
    for line in listed.splitlines():
        score_text, _, path = line.strip().partition(" ")
        try:
            score = float(score_text)
        except ValueError:
            continue
        if path.strip() != "":
            folders.append({"path": path.strip(), "label": Path(path.strip()).name or path.strip(), "score": score})
    folders.sort(key=lambda folder: -folder["score"])
    _KEPT.read_at, _KEPT.folders = now, folders
    return folders


# The most visited folders for the places beside the explorer and under the box, without the ones the places already hold.
def frequent_places(places: list[Place]) -> list[Frequent]:
    held = {os.path.normcase(place["path"]) for place in places}
    return [folder for folder in read_frequent() if os.path.normcase(folder["path"]) not in held][:FREQUENT_PLACES]


# What the visited folders add to the list under the box. An empty box gets the most visited ones. Typed words that are not the start of a path
# are looked for anywhere in a folder's path, in the order typed, the way `z` reads them: folders whose own name holds the last word come first.
# `taken` is what the list already offers, which is not offered twice.
def suggest_frequent(text: str, base_directory: str, taken: list[Suggestion]) -> list[FrequentSuggestion]:
    typed = clean_typed(text)
    if typed.startswith(("/", "\\", "~", ".")) or typed[1:2] == ":":
        return []
    words = typed.casefold().split()
    held = {os.path.normcase(str(resolve_typed(suggestion["value"], base_directory=base_directory))) for suggestion in taken}
    home = str(Path.home())
    named: list[FrequentSuggestion] = []
    others: list[FrequentSuggestion] = []
    for folder in read_frequent():
        path = folder["path"]
        if os.path.normcase(path) in held:
            continue
        folded = path.casefold()
        at = 0
        for word in words:
            at = folded.find(word, at)
            if at < 0:
                break
            at += len(word)
        if at < 0:
            continue
        shown = f"""~{path[len(home):]}""" if path == home or path.startswith(f"""{home}{os.sep}""") else path
        suggestion: FrequentSuggestion = {
            "value": path if path.endswith(os.sep) else f"""{path}{os.sep}""", "name": folder["label"], "kind": "folder", "size": None, "modified": None, "note": shown, "score": folder["score"],
        }
        if len(words) == 0 or words[-1] in folder["label"].casefold():
            named.append(suggestion)
        else:
            others.append(suggestion)
    return [*named, *others][:FREQUENT_SUGGESTED]
