import json
import os
from dataclasses import dataclass
from pathlib import Path

from stackops.scripts.python.helpers.helpers_webui.vault_file_constants import VAULT_JSON_FAULT_WORDS, VaultFindingRule, VaultFixKind
from stackops.scripts.python.helpers.helpers_webui.vault_file_findings import VaultFinding, VaultFindingPlace
from stackops.scripts.python.helpers.helpers_webui.vault_file_lines import VaultReading, read_vault_text
from stackops.scripts.python.helpers.helpers_webui.vault_file_outside import owns_file


# A vault file opened as far as it goes. `content` is None for a file this account cannot open, and `reading` is None for one that is not
# JSON. `findings` says why, and is empty for a file that reads as JSON. `foreign` says the file is some other kind of file altogether, which
# nothing more is worth checking in.
@dataclass(frozen=True)
class VaultOpened:
    findings: list[VaultFinding]
    content: bytes | None
    reading: VaultReading | None
    foreign: bool


def open_vault_text(path: Path, status: os.stat_result) -> VaultOpened:
    try:
        content = path.read_bytes()
    except PermissionError:
        owned = owns_file(status)
        return VaultOpened(
            findings=[_finding(
                rule="opens", title="This account is not allowed to open the file", fix="protect" if owned else "", places=[], said="",
                why="The file is yours, but its permissions shut everyone out, you included. Giving yourself access lets you, and nobody else, read and change it."
                if owned else "It belongs to another account on this machine, and only that account can let you in.",
            )], content=None, reading=None, foreign=False,
        )
    except OSError as error:
        return VaultOpened(
            findings=[_finding(rule="opens", title="The file could not be opened", why=f"""The machine said: {error.strerror or error}.""", fix="", places=[], said="")],
            content=None, reading=None, foreign=False,
        )
    try:
        text = content.decode("utf-8")
    except UnicodeDecodeError as error:
        return VaultOpened(
            findings=[_finding(
                rule="foreign", title="This is not a vault file", fix="", said="", places=[_line_place(line=content.count(b"\n", 0, error.start) + 1, note="")],
                why="A vault file is plain text. This one holds something else from that line on, as a file that was encrypted, compressed or saved in another form would.",
            )], content=content, reading=None, foreign=True,
        )
    if text.strip() == "":
        return VaultOpened(
            findings=[_finding(
                rule="json", title="The file is empty", fix="", places=[], said="",
                why="A vault file holds at least one login, so an empty one cannot be read. Delete it and create it afresh, or write a login into it.",
            )], content=content, reading=None, foreign=False,
        )
    if not text.lstrip().startswith("{"):
        return VaultOpened(
            findings=[_finding(
                rule="foreign", title="This is not a vault file", fix="", places=[], said="",
                why="A vault file starts with a curly bracket and goes on to list its logins. This file starts with something else, so it is some other kind of file.",
            )], content=content, reading=None, foreign=True,
        )
    try:
        return VaultOpened(findings=[], content=content, reading=read_vault_text(text), foreign=False)
    except json.JSONDecodeError as error:
        reason = next((words for start, words in VAULT_JSON_FAULT_WORDS if error.msg.startswith(start)), "")
        return VaultOpened(
            findings=[_finding(
                rule="json", title="The file is not written as valid JSON", fix="", said=f"""{error.msg} at line {error.lineno}, column {error.colno}""",
                why=f"""{reason} Nothing in the file can be read until this is put right, not even the logins that are written correctly.""".strip(),
                places=[_line_place(line=error.lineno, note=f"""column {error.colno}""")],
            )], content=content, reading=None, foreign=False,
        )


# What stands at the file's place is not a file at all.
def folder_finding() -> VaultFinding:
    return _finding(
        rule="folder", title="A folder is where the vault file should be", fix="", places=[], said="",
        why="The vault looks for a file at this place and finds a folder, so nothing can be read here and no vault file can be created. Move the folder away, or give it another name.",
    )


def _finding(rule: VaultFindingRule, title: str, why: str, fix: VaultFixKind, places: list[VaultFindingPlace], said: str) -> VaultFinding:
    return {"rule": rule, "check": "json" if rule == "json" else "opens", "level": "bad", "title": title, "why": why, "places": places, "fix": fix, "said": said}


# A place that is only a line of the file: the text cannot be read far enough to say which login it is in.
def _line_place(line: int, note: str) -> VaultFindingPlace:
    return {"key": "", "login": -1, "login_name": "", "account": "", "secret": -1, "secret_name": "", "field": "", "line": line, "note": note}
