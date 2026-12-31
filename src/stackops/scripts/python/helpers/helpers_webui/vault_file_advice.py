from collections import Counter
from datetime import date, datetime

from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_validation import is_valid_env_name
from stackops.scripts.python.helpers.helpers_webui.vault_file_constants import VAULT_DUE_SOON_DAYS, VaultCheckRule, VaultFindingLevel, VaultFindingRule
from stackops.scripts.python.helpers.helpers_webui.vault_file_findings import VaultFinding, VaultFindingPlace, find_place
from stackops.scripts.python.helpers.helpers_webui.vault_file_lines import VaultReading
from stackops.scripts.python.helpers.helpers_webui.vault_file_scan import written_logins
from stackops.secrets.constants import SECRETS_FILE_VERSION
from stackops.secrets.models import Login


# What is worth knowing about a file the vault reads without complaint: none of it stops the vault, and each can trip a person up later.
# Everything here is told from names, dates and counts. A value is only ever asked whether it is empty.
def advise_on_logins(logins: list[Login], version: str, reading: VaultReading, today: date, starter_logins: list[str]) -> list[VaultFinding]:
    entries = written_logins(reading.payload)
    findings: list[VaultFinding] = []

    def at(login: int, secret: int, steps: tuple[str | int, ...], field: str, note: str) -> VaultFindingPlace:
        return find_place(entries=entries, lines=reading.lines, login=login, secret=secret, steps=steps, field=field, note=note)

    def add(rule: VaultFindingRule, check: VaultCheckRule, level: VaultFindingLevel, places: list[VaultFindingPlace], one: str, several: str, why: str) -> None:
        if places:
            findings.append({"rule": rule, "check": check, "level": level, "title": one if len(places) == 1 else several, "why": why, "places": places, "fix": "", "said": ""})

    same: dict[tuple[str, str], list[int]] = {}
    for index, login in enumerate(logins):
        same.setdefault((login["name"], login.get("accountName", "")), []).append(index)
    for (name, account), indices in same.items():
        if len(indices) > 1:
            called = f"""“{name}”{f" ({account})" if account else ""}"""
            add(
                rule="duplicate-login", check="apart", level="warn", places=[at(login=index, secret=-1, steps=(), field="", note=f"""login {index + 1} in the file""") for index in indices],
                one="", several=f"""{len(indices)} logins are {"both" if len(indices) == 2 else "all"} called {called}""",
                why="A command that names a login cannot tell them apart, so copying, replacing or deleting one of them by name stops. Rename one, or give each an account of its own.",
            )
    for index, login in enumerate(logins):
        names = [secret["name"] for secret in login["secrets"]]
        for name in sorted({name for name in names if names.count(name) > 1}):
            add(
                rule="duplicate-secret", check="apart", level="warn", one="", several=f"""“{login["name"]}” has {names.count(name)} secrets called “{name}”""",
                places=[at(login=index, secret=position, steps=(), field="", note=f"""secret {position + 1} of this login""") for position, other in enumerate(names) if other == name],
                why="Replacing or deleting one of them by name cannot tell which is meant. Give each secret of a login a name of its own.",
            )

    uses = Counter(name for login in logins for secret in login["secrets"] for name in secret["keyValues"])
    unloadable: list[VaultFindingPlace] = []
    empty: list[VaultFindingPlace] = []
    repeated: list[VaultFindingPlace] = []
    due: list[VaultFindingPlace] = []
    soon: list[VaultFindingPlace] = []
    undated: list[VaultFindingPlace] = []
    for index, login in enumerate(logins):
        for position, secret in enumerate(login["secrets"]):
            for name, value in secret["keyValues"].items():
                if not is_valid_env_name(name):
                    unloadable.append(at(login=index, secret=position, steps=("keyValues", name), field=name, note=""))
                if value is None or (isinstance(value, str) and value.strip() == ""):
                    empty.append(at(login=index, secret=position, steps=("keyValues", name), field=name, note=""))
                if uses[name] > 1:
                    repeated.append(at(login=index, secret=position, steps=("keyValues", name), field=name, note=f"""used by {uses[name]} secrets"""))
            if "rotation" not in secret:
                continue
            last, every = secret["rotation"].get("lastRotated", ""), secret["rotation"].get("rotateEveryDays", 0)
            if last == "":
                if every:
                    undated.append(at(login=index, secret=position, steps=("rotation",), field="", note=f"""to be replaced every {every} day{"" if every == 1 else "s"}, with no date to count from"""))
                continue
            try:
                age = (today - datetime.fromisoformat(last).date()).days
            except ValueError:
                undated.append(at(login=index, secret=position, steps=("rotation", "lastRotated"), field="", note=f"""its date reads “{last}”, which is not written as year-month-day"""))
                continue
            if age < 0:
                undated.append(at(login=index, secret=position, steps=("rotation", "lastRotated"), field="", note=f"""its date, {last}, is in the future"""))
            elif every and age > every:
                due.append(at(login=index, secret=position, steps=("rotation",), field="", note=f"""{age - every} day{"" if age - every == 1 else "s"} overdue · replaced {last}, every {every} days"""))
            elif every and every - age <= VAULT_DUE_SOON_DAYS:
                soon.append(at(login=index, secret=position, steps=("rotation",), field="", note="due today" if every == age else f"""due in {every - age} day{"" if every - age == 1 else "s"}"""))

    add(
        rule="unloadable", check="loadable", level="warn", places=unloadable,
        one=f"""The value name “{unloadable[0]["field"] if unloadable else ""}” cannot be loaded into a terminal""", several=f"""{len(unloadable)} value names cannot be loaded into a terminal""",
        why="A value loads as an environment variable, whose name may hold letters, digits and underscores and cannot start with a digit. Loading a secret that has such a name stops.",
    )
    add(
        rule="due", check="rotation", level="warn", places=due, one="1 secret is past its replacement date", several=f"""{len(due)} secrets are past their replacement date""",
        why="By the date and the interval each one records itself. The longer a key stays in use, the more places it has been copied to.",
    )
    add(
        rule="soon", check="rotation", level="note", places=soon, one=f"""1 secret is due for replacement within {VAULT_DUE_SOON_DAYS} days""",
        several=f"""{len(soon)} secrets are due for replacement within {VAULT_DUE_SOON_DAYS} days""", why="Nothing is wrong yet. They are listed so the replacement can be planned.",
    )
    add(
        rule="undated", check="rotation", level="note", places=undated, one="1 secret keeps a replacement record that never comes due",
        several=f"""{len(undated)} secrets keep a replacement record that never comes due""", why="To count the days, the vault needs the date a secret was last replaced, written as year-month-day and not in the future.",
    )
    add(
        rule="empty", check="values", level="note", places=empty, one=f"""The value “{empty[0]["field"] if empty else ""}” is empty""", several=f"""{len(empty)} values are empty""",
        why="An empty value loads as an empty variable. That is fine where it is meant, and worth filling in where it was left for later.",
    )
    names = sorted({place["field"] for place in repeated})
    add(
        rule="repeated", check="shared", level="note", places=sorted(repeated, key=lambda place: place["field"]),
        one="", several=f"""The value name “{names[0]}” is used by {uses[names[0]]} secrets""" if len(names) == 1 else f"""{len(names)} value names are used by more than one secret""",
        why="Fine while secrets are loaded one at a time. Loading several at once stops when two of them give one name different values.",
    )
    if [login["name"] for login in logins] == starter_logins:
        findings.append({
            "rule": "examples", "check": "", "level": "note", "title": "It still holds the example logins", "places": [], "fix": "", "said": "",
            "why": "They came with the new file and carry placeholder values. Replace them with logins of your own on the Vault page.",
        })
    if version != SECRETS_FILE_VERSION:
        findings.append({
            "rule": "version", "check": "format", "level": "note", "title": f"""It is written for version {version} of the vault's format""", "fix": "", "said": "",
            "places": [find_place(entries=entries, lines=reading.lines, login=-1, secret=-1, steps=("version",), field="", note="")],
            "why": f"""This StackOps writes version {SECRETS_FILE_VERSION}. The vault reads the file all the same, but logins cannot be added from it to a vault file of another version.""",
        })
    return findings
