import io
import threading
from contextlib import redirect_stdout
from typing import TypedDict, cast

import typer

from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_candidates import SecretCandidate, SecretSelectors, resolve_secret_candidates
from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_support import clean_optional_selector, clean_selector_values
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_search_bundles import OpenedSearch, bundle_id, open_search
from stackops.scripts.python.helpers.helpers_webui.vault_store import read_vault_login
from stackops.secrets.search import render_secret_value

# The command says what it did not find by printing it. That is kept out of the server's own output, one request at a time: two threads
# swapping the output at once could leave it swapped.
_QUIET = threading.Lock()
LIST_FIELDS = ("terms", "tags", "login_tags", "secret_tags", "scopes", "keys")


# `versions` is the version of every file that was searched, by its name, so the page can tell that its list is of older files.
class VaultSearchMatches(TypedDict):
    versions: dict[str, str]
    ids: list[str]


class VaultSearchValue(TypedDict):
    text: str


# The bundles `devops vault search --all-matches` selects, by the command's own code: every term must be found, whatever its case, somewhere
# in what the command searches of a bundle, and every exact selector must hold. The fields carry the command's parameter names. Every file is
# searched, as with `--source all`: the page narrows to one of them itself. With nothing asked for, every bundle matches, where the command
# would ask for a term.
def match_search_bundles(body: object) -> VaultSearchMatches | VaultProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    base_directory, login_name, secret_name = payload.get("base"), payload.get("login_name"), payload.get("secret_name")
    if not isinstance(base_directory, str):
        return VaultProblem(status=400, message="`base` must be text.")
    if not isinstance(login_name, str | None) or not isinstance(secret_name, str | None):
        return VaultProblem(status=400, message="`login_name` and `secret_name` must be text or null.")
    lists: dict[str, list[str]] = {}
    for field in LIST_FIELDS:
        given = payload.get(field)
        if not isinstance(given, list) or not all(isinstance(item, str) for item in cast(list[object], given)):
            return VaultProblem(status=400, message=f"""`{field}` must be a list of text.""")
        lists[field] = cast(list[str], given)
    selectors = SecretSelectors(
        login_name=clean_optional_selector(login_name),
        secret_name=clean_optional_selector(secret_name),
        tags=clean_selector_values(lists["tags"]),
        login_tags=clean_selector_values(lists["login_tags"]),
        secret_tags=clean_selector_values(lists["secret_tags"]),
        scopes=clean_selector_values(lists["scopes"]),
        keys=clean_selector_values(lists["keys"]),
    )
    opened = open_search(base_directory)
    match opened:
        case VaultProblem():
            return opened
        case OpenedSearch():
            pass
    matches: tuple[SecretCandidate, ...]
    if not any(term.strip() for term in lists["terms"]) and not selectors.has_any():
        matches = tuple(opened.candidates)
    else:
        try:
            with _QUIET, redirect_stdout(io.StringIO()):
                matches = resolve_secret_candidates(candidates=opened.candidates, terms=lists["terms"], selectors=selectors, selection_mode="all", preview_secrets=False)
        except typer.Exit:
            matches = ()
    return {"versions": {file["name"]: file["version"] for file in opened.files}, "ids": [bundle_id(candidate) for candidate in matches]}


# One value of one secret, for the page to show or copy because the person asked for it. The bundle is named by its file, the version of that
# file the page was shown, the login's place in it and the secret's place in the login.
def read_search_value(body: object) -> VaultSearchValue | VaultProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    base_directory, source, version, key = payload.get("base"), payload.get("source"), payload.get("version"), payload.get("key")
    index, secret = payload.get("index"), payload.get("secret")
    if not isinstance(base_directory, str) or not isinstance(source, str) or not isinstance(version, str) or not isinstance(key, str):
        return VaultProblem(status=400, message="`base`, `source`, `version` and `key` must be text.")
    if not isinstance(index, int) or isinstance(index, bool) or not isinstance(secret, int) or isinstance(secret, bool) or index < 0 or secret < 0:
        return VaultProblem(status=400, message="`index` and `secret` must be whole numbers.")
    found = read_vault_login(base_directory=base_directory, source=source, index=str(index), version=version)
    match found:
        case VaultProblem():
            return found
        case _:
            secrets = found["login"]["secrets"]
    if secret >= len(secrets) or key not in secrets[secret]["keyValues"]:
        return VaultProblem(status=404, message="That value is no longer in the vault.")
    return {"text": render_secret_value(secrets[secret]["keyValues"][key])}
