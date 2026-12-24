import hashlib
from typing import TypedDict, cast

from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_actions import add_secrets_entry
from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_validation import is_valid_env_name
from stackops.scripts.python.helpers.helpers_webui.vault_add_constants import VAULT_ADD_MOVED_ON, VAULT_ADD_NAME_RULE
from stackops.scripts.python.helpers.helpers_webui.vault_file_problem import explain_vault_problem
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem, login_from_form
from stackops.scripts.python.helpers.helpers_webui.vault_views import vault_sources
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file
from stackops.secrets.lock import LockedSecretsFile, lock_secrets_file


# What a save wrote: the file, whether the save created it, the login's place in it, and how many logins the file and secrets the login now hold.
class VaultAdded(TypedDict):
    path: str
    created: bool
    index: int
    logins: int
    secrets: int


# Adds one login to a vault file, or changes the one login of that name there, with `devops vault add`'s own code. The login arrives the way the
# Vault page's form sends one: each secret carries `values`, its rows in order. `how` says what to do about the name:
#   new      a login of its own, after the ones the file holds. A file that is not there yet is created, with its schema beside it.
#   join     the secrets sent are added to the one login of that name; everything that login holds stays as it is.
#   replace  the one login of that name is replaced by what was sent.
# `version` is the file as the view was shown it, and is checked for every `how`: what the view said would happen (a new login, one more secret,
# what is replaced) is only true of that file. Nothing here returns or logs a value.
def add_vault_secret(body: object) -> VaultAdded | VaultProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    base_directory, source, version, how = payload.get("base"), payload.get("source"), payload.get("version"), payload.get("how")
    if not isinstance(base_directory, str) or not isinstance(source, str) or not isinstance(version, str):
        return VaultProblem(status=400, message="`base`, `source` and `version` must be text.")
    try:
        path = dict(vault_sources(base_directory)).get(source)
    except ValueError as error:
        return VaultProblem(status=400, message=str(error))
    if path is None:
        return VaultProblem(status=404, message=f"""There is no vault file called {source} for this folder.""")
    with lock_secrets_file(path) as locked:
        return _add_to_file(locked=locked, form=payload.get("login"), version=version, how=how)


def _add_to_file(*, locked: LockedSecretsFile, form: object, version: str, how: object) -> VaultAdded | VaultProblem:
    path = locked.path
    try:
        content = path.read_bytes() if path.is_file() else None
    except OSError as error:
        return VaultProblem(status=422, message=f"""Nothing was saved. This machine does not let the vault file be opened: {error.strerror}.""")
    if version != ("" if content is None else hashlib.sha256(content).hexdigest()):
        return VaultProblem(status=409, message=VAULT_ADD_MOVED_ON)
    entry = login_from_form(form=form, original=None)
    match entry:
        case VaultProblem():
            return entry
        case dict():
            fresh = cast(list[dict[str, object]], entry["secrets"])
    for secret in fresh:
        unusable = [key for key in cast(dict[str, object], secret["keyValues"]) if not is_valid_env_name(key)]
        if len(unusable) > 0:
            return VaultProblem(status=422, message=f"""{unusable[0]} cannot be loaded into a terminal under that name. {VAULT_ADD_NAME_RULE}""")
    try:
        held = [] if content is None else load_secrets_file(path)["entries"]
    except SecretsSchemaError as error:
        return VaultProblem(status=422, message=f"""Nothing was saved, because the vault file cannot be read. {explain_vault_problem(message=str(error), path=path)["what"]}""")
    same = [index for index, login in enumerate(held) if login["name"] == entry.get("name")]
    written: object
    match how:
        case "new":
            written = entry
        case "join" | "replace" if len(same) != 1:
            return VaultProblem(status=422, message=f"""That needs exactly one login called {entry.get("name")} in the file, and it holds {len(same)}. Nothing was saved.""")
        case "join":
            taken = {secret["name"] for secret in held[same[0]]["secrets"]}
            twice = [secret["name"] for secret in fresh if secret["name"] in taken]
            if len(twice) > 0:
                return VaultProblem(status=422, message=f"""{entry.get("name")} already has a secret called {twice[0]}. Give this one another name.""")
            written = {**held[same[0]], "secrets": [*held[same[0]]["secrets"], *fresh]}
        case "replace":
            written = entry
        case _:
            return VaultProblem(status=400, message="`how` must be new, join or replace.")
    try:
        saved = add_secrets_entry(locked, entry=written, create=content is None, replace=how != "new", dry_run=False)
    except SecretsSchemaError as error:
        return VaultProblem(status=422, message=f"""Nothing was saved. {explain_vault_problem(message=str(error), path=path)["what"]}""")
    except UnicodeError:
        return VaultProblem(status=422, message="Nothing was saved. The vault file must hold UTF-8 text.")
    except (OSError, ValueError) as error:
        return VaultProblem(status=422, message=f"""Nothing was saved. {error}""")
    return {
        "path": str(path),
        "created": content is None,
        "index": len(held) if how == "new" else same[0],
        "logins": len(held) + (1 if how == "new" else 0),
        "secrets": len(saved["secrets"]),
    }
