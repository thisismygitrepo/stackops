import json
import re
from dataclasses import dataclass

from stackops.scripts.python.helpers.helpers_webui.vault_file_constants import VAULT_LINE_DEPTH
from stackops.scripts.python.helpers.helpers_webui.vault_file_findings import VaultFileLines

_TOKEN = re.compile(r'"(?:[^"\\]|\\.)*"|[{}\[\],:]|[^\s{}\[\],:"]+')


# A vault file's text read as JSON without judging it. `twice` holds, for each group of named fields, the names written there more than once,
# by the group's identity: the JSON reader keeps only the last of them and says nothing. `lines` is where each thing starts in the text.
@dataclass(frozen=True)
class VaultReading:
    payload: object
    twice: dict[int, list[str]]
    lines: VaultFileLines


@dataclass
class _Frame:
    array: bool
    step: str | int
    wants_name: bool


# Raises `json.JSONDecodeError` for text that is not JSON.
def read_vault_text(text: str) -> VaultReading:
    twice: dict[int, list[str]] = {}

    def group(pairs: list[tuple[str, object]]) -> dict[str, object]:
        fields = dict(pairs)
        if len(fields) < len(pairs):
            names = [name for name, _ in pairs]
            twice[id(fields)] = sorted({name for name in names if names.count(name) > 1})
        return fields

    payload: object = json.loads(text, object_pairs_hook=group)
    return VaultReading(payload=payload, twice=twice, lines=_locate_lines(text))


# The line each thing in a JSON text starts on, by the steps that lead to it: `("entries", 2, "secrets", 0, "keyValues", "API_KEY")`.
# A named field counts from its name, an item of a list from where it starts. Only for text that has already been read as JSON.
def _locate_lines(text: str) -> VaultFileLines:
    found: VaultFileLines = {}
    frames: list[_Frame] = []
    line, at = 1, 0
    for token in _TOKEN.finditer(text):
        line += text.count("\n", at, token.start())
        at = token.start()
        word = token.group()
        if word == "}" or word == "]":
            frames.pop()
            continue
        if word == ":":
            continue
        top = frames[-1] if frames else None
        if word == ",":
            if top is not None and top.array and isinstance(top.step, int):
                top.step += 1
            elif top is not None:
                top.wants_name = True
            continue
        if top is not None and (top.array or top.wants_name):
            if top.wants_name:
                top.step = str(json.loads(word))
                top.wants_name = False
            path = tuple(frame.step for frame in frames)
            if len(path) <= VAULT_LINE_DEPTH:
                found[path] = line
            if not top.array:
                continue
        if word == "{":
            frames.append(_Frame(array=False, step="", wants_name=True))
        elif word == "[":
            frames.append(_Frame(array=True, step=0, wants_name=False))
    return found
