import re
from dataclasses import dataclass
from pathlib import Path
from typing import cast

from stackops.scripts.python.helpers.helpers_webui.vault_file_findings import VaultFinding, VaultFindingPlace, find_place
from stackops.scripts.python.helpers.helpers_webui.vault_file_lines import VaultReading
from stackops.scripts.python.helpers.helpers_webui.vault_file_problem import split_vault_problem
from stackops.secrets.constants import SECRETS_FILE_VERSION
from stackops.secrets.loader import SecretsSchemaError, parse_secret_login
from stackops.secrets.models import Login

_TOP_FIELDS = ("$schema", "version", "entries")
_UNKNOWN_FIELD = re.compile(r"unknown key\(s\): ([^,]+?)[,.]")
# The groups of named fields inside a secret, with what a place in each is called.
_SECRET_GROUPS = (("keyValues", "among its values"), ("rotation", "in its replacement record"), ("metadata", "among its other details"))


# The file's list of logins as written, or nothing where the file has none.
def written_logins(payload: object) -> list[object]:
    entries = cast(dict[str, object], payload).get("entries") if isinstance(payload, dict) else None
    return cast(list[object], entries) if isinstance(entries, list) else []


# `logins` are the logins that read, as the vault's own reader returns them: all of the file's when nothing was found.
@dataclass(frozen=True)
class VaultStructure:
    findings: list[VaultFinding]
    logins: list[Login]
    version: str


# Everything that keeps the vault from reading a file that is valid JSON. The vault's own reader stops at the first thing wrong; this asks it
# about each login by itself, so every login that does not read is named, with the first thing wrong in it.
def scan_structure(reading: VaultReading, path: Path) -> VaultStructure:
    payload = reading.payload
    if not isinstance(payload, dict):
        return VaultStructure(
            findings=[_shape("The file does not hold a group of named fields", "A vault file starts with a curly bracket and holds its version and its list of logins.", [])], logins=[], version="",
        )
    fields = cast(dict[str, object], payload)
    entries = written_logins(payload)
    findings: list[VaultFinding] = []

    def top(name: str) -> VaultFindingPlace:
        return find_place(entries=entries, lines=reading.lines, login=-1, secret=-1, steps=(name,), field=name, note="")

    unknown = [name for name in fields if name not in _TOP_FIELDS]
    if unknown:
        findings.append(_shape(
            f"""The file has {"a field" if len(unknown) == 1 else "fields"} the vault does not know: {", ".join(unknown)}""",
            "The vault refuses a file with a field it does not know. Remove it, or correct its spelling.", [top(name) for name in unknown],
        ))
    reference = fields.get("$schema")
    if reference is not None and not (isinstance(reference, str) and reference.strip()):
        findings.append(_shape("The line that names the schema file is empty, or not text", "Remove the line, or let it name the schema file beside the vault file.", [top("$schema")]))
    version = fields.get("version")
    if not (isinstance(version, str) and version.strip()):
        findings.append(_shape(
            "The file does not say which version of the vault it is written for",
            f"""The vault needs the line "version": "{SECRETS_FILE_VERSION}" near the top of the file, with the number in double quotes.""", [top("version")] if "version" in fields else [],
        ))
    if not isinstance(fields.get("entries"), list):
        findings.append(_shape("The file has no list of logins", """The logins belong in a list named "entries", written in square brackets.""", [top("entries")] if "entries" in fields else []))
    elif len(entries) == 0:
        findings.append(_shape("The file's list of logins is empty", "A vault file holds at least one login. Write one into the list, or delete the file and create it afresh.", [top("entries")]))
    logins: list[Login] = []
    for index, entry in enumerate(entries):
        try:
            logins.append(parse_secret_login(entry=entry, entry_index=index))
        except SecretsSchemaError as error:
            parts = split_vault_problem(message=str(error), path=path)
            # A field the vault does not know is named after the place it stands in, so the line is that field's own.
            stray = _UNKNOWN_FIELD.search(str(error))
            steps = parts.steps if stray is None else (*parts.steps, stray.group(1))
            findings.append({
                "rule": "login", "check": "logins", "level": "bad", "title": parts.what, "why": "", "fix": "", "said": parts.said,
                "places": [find_place(entries=entries, lines=reading.lines, login=index, secret=parts.secret, steps=steps, field="", note="")],
            })
    return VaultStructure(findings=findings, logins=logins, version=version if isinstance(version, str) else "")


def _shape(title: str, why: str, places: list[VaultFindingPlace]) -> VaultFinding:
    return {"rule": "shape", "check": "shape", "level": "bad", "title": title, "why": why, "places": places, "fix": "", "said": ""}


# The names written more than once inside one group of fields. JSON allows it and keeps the last, so no reader of the file ever sees the others.
def scan_twice(reading: VaultReading) -> list[VaultFinding]:
    entries = written_logins(reading.payload)
    places: list[VaultFindingPlace] = []

    def note(group: object, login: int, secret: int, steps: tuple[str, ...], where: str) -> None:
        for name in reading.twice.get(id(group), []):
            places.append(find_place(entries=entries, lines=reading.lines, login=login, secret=secret, steps=(*steps, name), field=name, note=where))

    note(group=reading.payload, login=-1, secret=-1, steps=(), where="at the top of the file")
    for index, entry in enumerate(entries):
        if not isinstance(entry, dict):
            continue
        login = cast(dict[str, object], entry)
        note(group=login, login=index, secret=-1, steps=(), where="in the login itself")
        note(group=login.get("metadata"), login=index, secret=-1, steps=("metadata",), where="among its other details")
        secrets = login.get("secrets")
        for position, record in enumerate(cast(list[object], secrets) if isinstance(secrets, list) else []):
            if not isinstance(record, dict):
                continue
            note(group=record, login=index, secret=position, steps=(), where="in the secret itself")
            for field, where in _SECRET_GROUPS:
                note(group=cast(dict[str, object], record).get(field), login=index, secret=position, steps=(field,), where=where)
    if len(places) == 0:
        return []
    return [{
        "rule": "twice", "check": "twice", "level": "warn", "fix": "", "said": "", "places": places,
        "title": f"""“{places[0]["field"]}” is written twice in one place""" if len(places) == 1 else f"""{len(places)} names are written twice in one place""",
        "why": "Only the one written last is read. The other is ignored without a word, and is gone for good the next time anything in this file is saved through the app.",
    }]
