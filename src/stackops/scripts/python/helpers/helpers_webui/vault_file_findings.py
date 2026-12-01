from typing import Literal, TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.vault_file_constants import (
    VaultCheckRule,
    VaultCheckState,
    VaultFindingLevel,
    VaultFindingRule,
    VaultFixKind,
)

type VaultFileLines = dict[tuple[str | int, ...], int]


# Where in the file a finding points. `login` and `secret` are places in the file's lists, -1 when the finding is not inside one, with the
# names found there. `field` is the value name or field the finding is about, `line` is 0 when it is not known, `note` says what sets this
# place apart from the finding's others, and `key` tells one place from another across two checks. None of them ever holds a value.
class VaultFindingPlace(TypedDict):
    key: str
    login: int
    login_name: str
    account: str
    secret: int
    secret_name: str
    field: str
    line: int
    note: str


# One thing a check found. `check` is the check it belongs to, empty for a remark that is no check's verdict. `title` says what is wrong and
# `why` what follows from it. `fix` names the repair the server can make itself, and `said` is the checker's own sentence where there is one.
class VaultFinding(TypedDict):
    rule: VaultFindingRule
    check: VaultCheckRule | Literal[""]
    level: VaultFindingLevel
    title: str
    why: str
    places: list[VaultFindingPlace]
    fix: VaultFixKind
    said: str


# One check that found nothing, or did not run.
class VaultCheckLine(TypedDict):
    rule: VaultCheckRule
    state: VaultCheckState
    title: str
    detail: str


# A place inside the file, labelled with the names found there. `entries` is the file's list of logins as written, which may hold anything:
# this is also used on a file the vault refuses. `steps` leads from the secret, or from the login when there is none, to what is meant.
def find_place(entries: list[object], lines: VaultFileLines, login: int, secret: int, steps: tuple[str | int, ...], field: str, note: str) -> VaultFindingPlace:
    entry = entries[login] if 0 <= login < len(entries) else None
    fields = cast(dict[str, object], entry) if isinstance(entry, dict) else {}
    secrets = fields.get("secrets")
    record = cast(list[object], secrets)[secret] if isinstance(secrets, list) and 0 <= secret < len(cast(list[object], secrets)) else None
    name, account = fields.get("name"), fields.get("accountName")
    secret_name = cast(dict[str, object], record).get("name") if isinstance(record, dict) else None
    login_name = name if isinstance(name, str) else ""
    secret_label = secret_name if isinstance(secret_name, str) else ""
    path: tuple[str | int, ...] = (*(("entries", login) if login >= 0 else ()), *(("secrets", secret) if secret >= 0 else ()), *steps)
    return {
        "key": "/".join([login_name or f"""#{login}""", account if isinstance(account, str) else "", secret_label or f"""#{secret}""", field]),
        "login": login,
        "login_name": login_name,
        "account": account if isinstance(account, str) else "",
        "secret": secret,
        "secret_name": secret_label,
        "field": field,
        # The line of the thing itself, or of the nearest thing around it that has one.
        "line": next((lines[path[:size]] for size in range(len(path), 0, -1) if path[:size] in lines), 0),
        "note": note,
    }
