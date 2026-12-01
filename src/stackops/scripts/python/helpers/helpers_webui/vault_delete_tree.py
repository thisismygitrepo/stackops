import hashlib
import json
from datetime import date, datetime
from typing import cast

from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_candidates import SecretSelectors, build_secret_candidates, filter_secret_candidates
from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_support import clean_optional_selector, clean_selector_values
from stackops.scripts.python.helpers.helpers_webui.vault_delete_constants import VAULT_READERS, VaultAskedFor
from stackops.scripts.python.helpers.helpers_webui.vault_delete_model import VaultDeleteTree, VaultSecretPlace, VaultTreeFile, VaultTreeLogin, VaultTreeRotation, VaultTreeSecret
from stackops.scripts.python.helpers.helpers_webui.vault_file_constants import VAULT_DUE_SOON_DAYS, VaultRotationState
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_views import vault_sources
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file
from stackops.secrets.models import Login, SecretRecord, SecretsFile

BAD_PRESET = "`preset` must be a JSON object of the command's parameter names."


# Every vault file the Vault page lists, as a tree of names to tick: logins, their secrets, and the names of each secret's values. No value is
# read into what this returns. `preset_text` is what the view was opened with, as JSON by the names of `devops vault delete`'s parameters.
def read_delete_tree(base_directory: str, preset_text: str) -> VaultDeleteTree | VaultProblem:
    try:
        sources = vault_sources(base_directory)
        preset = cast(object, json.loads(preset_text)) if preset_text else {}
    except json.JSONDecodeError:
        return VaultProblem(status=400, message=BAD_PRESET)
    except ValueError as error:
        return VaultProblem(status=400, message=str(error))
    if not isinstance(preset, dict):
        return VaultProblem(status=400, message=BAD_PRESET)
    today = date.today()
    files: list[VaultTreeFile] = []
    loaded: list[tuple[str, SecretsFile]] = []
    for name, path in sources:
        if not path.is_file():
            files.append({"name": name, "path": str(path), "exists": False, "version": "", "problem": "", "logins": []})
            continue
        version = hashlib.sha256(path.read_bytes()).hexdigest()
        try:
            secrets_file = load_secrets_file(path)
        except SecretsSchemaError as error:
            files.append({"name": name, "path": str(path), "exists": True, "version": version, "problem": str(error), "logins": []})
            continue
        loaded.append((name, secrets_file))
        logins = [_login_view(index=index, login=login, source=name, today=today) for index, login in enumerate(secrets_file["entries"])]
        files.append({"name": name, "path": str(path), "exists": True, "version": version, "problem": "", "logins": logins})
    asked, matches = _asked_for(preset=cast(dict[str, object], preset), loaded=loaded)
    return {"files": files, "asked": asked, "matches": matches}


def _login_view(index: int, login: Login, source: str, today: date) -> VaultTreeLogin:
    return {
        "index": index,
        "name": login["name"],
        "account": login.get("accountName", ""),
        "description": login.get("description", ""),
        "tags": login.get("tags", []),
        "secrets": [_secret_view(index=position, login=login, secret=secret, source=source, today=today) for position, secret in enumerate(login["secrets"])],
    }


def _secret_view(index: int, login: Login, secret: SecretRecord, source: str, today: date) -> VaultTreeSecret:
    # StackOps' own tools only look in the person's own file.
    readers = [reader.tool for reader in VAULT_READERS if source == "user" and login["name"] == reader.login and all(key in secret["keyValues"] for key in reader.keys)]
    return {
        "index": index,
        "name": secret["name"],
        "description": secret.get("description", ""),
        "tags": secret["tags"],
        "scopes": secret["scopes"],
        "rotation": _rotation_view(secret=secret, today=today),
        "values": list(secret["keyValues"]),
        "used_by": readers[0] if readers else "",
    }


def _rotation_view(secret: SecretRecord, today: date) -> VaultTreeRotation | None:
    if "rotation" not in secret:
        return None
    rotation = secret["rotation"]
    last = rotation.get("lastRotated", "")
    every = rotation.get("rotateEveryDays", 0)
    try:
        age = (today - datetime.fromisoformat(last).date()).days if last else -1
    except ValueError:
        age = -1
    state: VaultRotationState = "undated" if age < 0 else "unscheduled" if every == 0 else "due" if age > every else "soon" if every - age <= VAULT_DUE_SOON_DAYS else "fine"
    return {"state": state, "last": last, "every": every, "age": age, "owner": rotation.get("owner", "")}


# The secrets the command would select for what the view was opened with, found with the command's own matching. Like the command, it looks in
# the project's files when no file is named and one of them is there, and in the person's own otherwise; and it takes several matches for an
# answer only when every match was asked for.
def _asked_for(preset: dict[str, object], loaded: list[tuple[str, SecretsFile]]) -> tuple[VaultAskedFor, list[VaultSecretPlace]]:
    login_name, secret_name = preset.get("login_name"), preset.get("secret_name")
    selectors = SecretSelectors(
        login_name=clean_optional_selector(login_name if isinstance(login_name, str) else None),
        secret_name=clean_optional_selector(secret_name if isinstance(secret_name, str) else None),
        tags=clean_selector_values(_texts(preset.get("tags"))),
        login_tags=clean_selector_values(_texts(preset.get("login_tags"))),
        secret_tags=clean_selector_values(_texts(preset.get("secret_tags"))),
        scopes=clean_selector_values(_texts(preset.get("scopes"))),
        keys=clean_selector_values(_texts(preset.get("keys"))),
    )
    terms = [term.casefold() for text in _texts(preset.get("terms")) for term in text.split()]
    if not selectors.has_any() and len(terms) == 0:
        return "", []
    match preset.get("secrets_source"):
        case "user" | "u":
            kinds = ["user"]
        case "workspace" | "w":
            kinds = ["workspace"]
        case "all" | "a":
            kinds = ["workspace", "user"]
        case _:
            kinds = ["workspace"] if any(name.split(":")[0] == "workspace" for name, _ in loaded) else ["user"]
    matches: list[VaultSecretPlace] = [
        {"source": name, "login": candidate.entry_index, "secret": candidate.secret_index, "keys": list(selectors.keys or candidate.key_values)}
        for name, secrets_file in loaded
        if name.split(":")[0] in kinds
        for candidate in filter_secret_candidates(build_secret_candidates(secrets_file), selectors)
        if all(any(term in value.casefold() for value in candidate.searchable_values) for term in terms)
    ]
    if len(matches) == 0:
        return "nothing", []
    return ("ticked" if len(matches) == 1 or preset.get("all_matches") is True else "several"), matches


def _texts(value: object) -> list[str]:
    if isinstance(value, str):
        return [value]
    return [item for item in cast(list[object], value) if isinstance(item, str)] if isinstance(value, list) else []
