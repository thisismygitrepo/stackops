from datetime import date, datetime
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_validation import is_valid_env_name
from stackops.scripts.python.helpers.helpers_webui.vault_file_problem import vault_problem_line
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_stats_constants import (
    VAULT_STATS_DUE_SOON_DAYS,
    VAULT_STATS_LOGIN_NOTES,
    VaultStatsLoginNote,
    VaultStatsRotationState,
)
from stackops.scripts.python.helpers.helpers_webui.vault_views import vault_sources
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file
from stackops.secrets.models import Login, SecretRecord, SecretRotation
from stackops.secrets.search import render_secret_value


# `age` is the days since the secret was last replaced and `every` the days between replacements; each is 0 where the record does not say.
class VaultStatsRotation(TypedDict):
    state: VaultStatsRotationState
    last: str
    every: int
    age: int
    owner: str


# One value of a secret, without the value: its name, whether anything is written in it, and whether the name can be loaded into a terminal.
# `variant` tells apart the different values the vault files give one name, counted from 0: two secrets that give a name the same value carry
# the same number, which is all the page learns about either.
class VaultStatsValue(TypedDict):
    name: str
    blank: bool
    loadable: bool
    variant: int


class VaultStatsSecret(TypedDict):
    name: str
    tags: list[str]
    scopes: list[str]
    described: bool
    values: list[VaultStatsValue]
    rotation: VaultStatsRotation | None


# `index` is the login's place in its file, which is how the Vault page names it. `notes` are the optional notes it carries.
class VaultStatsLogin(TypedDict):
    index: int
    name: str
    account: str
    tags: list[str]
    notes: list[VaultStatsLoginNote]
    secrets: list[VaultStatsSecret]


# `problem` says why a file that exists could not be read.
class VaultStatsFile(TypedDict):
    name: str
    path: str
    exists: bool
    problem: str
    logins: list[VaultStatsLogin]


class VaultStatsView(TypedDict):
    today: str
    due_soon_days: int
    files: list[VaultStatsFile]


# What every vault file of the folder holds, the way `devops vault stats` reads them, down to each secret: names, labels and dates, never a value.
def read_vault_stats(base_directory: str) -> VaultStatsView | VaultProblem:
    try:
        sources = vault_sources(base_directory)
    except ValueError as error:
        return VaultProblem(status=400, message=str(error))
    today = date.today()
    read = [(name, path, _read_entries(path)) for name, path in sources]
    variants: dict[str, dict[str, int]] = {}
    for _name, _path, entries in read:
        if isinstance(entries, list):
            for login in entries:
                for secret in login["secrets"]:
                    for key, value in secret["keyValues"].items():
                        known = variants.setdefault(key, {})
                        known.setdefault(render_secret_value(value), len(known))
    files: list[VaultStatsFile] = []
    for name, path, entries in read:
        match entries:
            case None:
                files.append({"name": name, "path": str(path), "exists": False, "problem": "", "logins": []})
            case str():
                files.append({"name": name, "path": str(path), "exists": True, "problem": entries, "logins": []})
            case list():
                files.append({
                    "name": name, "path": str(path), "exists": True, "problem": "",
                    "logins": [_login_view(index=index, login=login, today=today, variants=variants) for index, login in enumerate(entries)],
                })
    return {"today": today.isoformat(), "due_soon_days": VAULT_STATS_DUE_SOON_DAYS, "files": files}


# The logins of one file, the reason it cannot be read, or None for a file that is not there.
def _read_entries(path: Path) -> list[Login] | str | None:
    if not path.is_file():
        return None
    try:
        return load_secrets_file(path)["entries"]
    except OSError as error:
        return f"""This account could not open the file. The machine said: {error.strerror or error}."""
    except SecretsSchemaError as error:
        return vault_problem_line(message=str(error), path=path)
    except UnicodeDecodeError:
        return "The file is not text, so it cannot be a vault file."


def _login_view(index: int, login: Login, today: date, variants: dict[str, dict[str, int]]) -> VaultStatsLogin:
    return {
        "index": index,
        "name": login["name"],
        "account": login.get("accountName", ""),
        "tags": login.get("tags", []),
        "notes": [note for field, note in VAULT_STATS_LOGIN_NOTES.items() if field in login],
        "secrets": [_secret_view(secret=secret, today=today, variants=variants) for secret in login["secrets"]],
    }


def _secret_view(secret: SecretRecord, today: date, variants: dict[str, dict[str, int]]) -> VaultStatsSecret:
    return {
        "name": secret["name"],
        "tags": secret["tags"],
        "scopes": secret["scopes"],
        "described": "description" in secret,
        "values": [
            {
                "name": key,
                "blank": value is None or value == [] or value == {} or (isinstance(value, str) and value.strip() == ""),
                "loadable": is_valid_env_name(key),
                "variant": variants[key][render_secret_value(value)],
            }
            for key, value in secret["keyValues"].items()
        ],
        "rotation": _rotation_view(rotation=secret["rotation"], today=today) if "rotation" in secret else None,
    }


def _rotation_view(rotation: SecretRotation, today: date) -> VaultStatsRotation:
    last = rotation.get("lastRotated", "")
    every = rotation.get("rotateEveryDays", 0)
    try:
        age = (today - datetime.fromisoformat(last).date()).days if last else 0
        readable = True
    except ValueError:
        age = 0
        readable = False
    state: VaultStatsRotationState
    if not readable:
        state = "unreadable"
    elif not last:
        state = "undated" if every > 0 else "empty"
    elif age < 0:
        state = "ahead"
    elif every == 0:
        state = "unscheduled"
    elif age > every:
        state = "due"
    else:
        state = "soon" if every - age <= VAULT_STATS_DUE_SOON_DAYS else "fine"
    return {"state": state, "last": last, "every": every, "age": age, "owner": rotation.get("owner", "")}
