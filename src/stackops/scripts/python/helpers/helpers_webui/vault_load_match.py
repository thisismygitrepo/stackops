from typing import TypedDict, cast

from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_candidates import SecretSelectors, filter_secret_candidates
from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_support import clean_optional_selector, clean_selector_values
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_load_constants import CUSTOM_SOURCE, GONE, MOVED_ON
from stackops.scripts.python.helpers.helpers_webui.vault_load_listing import OpenedSource, custom_path, open_sources
from stackops.secrets.search import render_secret_value


# One secret, named by the file it is in and its place there. A place only means the same secret while the file is the same.
class LoadPick(TypedDict):
    source: str
    entry: int
    secret: int


# What a selection handed to the view picks out. `asked` is false when nothing was handed over, and `read` names the files the command would
# have looked in for it.
class LoadMatch(TypedDict):
    asked: bool
    read: list[str]
    picks: list[LoadPick]


class LoadValue(TypedDict):
    text: str


def texts(value: object) -> list[str]:
    return [item for item in cast(list[object], value) if isinstance(item, str)] if isinstance(value, list) else []


# The files `devops vault load` reads for a choice of `--custom-path` and `--source`: the one file when a path is given, and with neither the
# project's files that exist, or else the user's.
def _sources_read(opened: list[OpenedSource], base_directory: str, custom: str, source: str) -> list[OpenedSource] | VaultProblem:
    chosen = custom_path(base_directory=base_directory, custom=custom)
    if chosen is not None:
        return [candidate for candidate in opened if candidate.path == chosen]
    listed = [candidate for candidate in opened if candidate.name != CUSTOM_SOURCE]
    project = [candidate for candidate in listed if candidate.name != "user"]
    match source.casefold():
        case "user" | "u":
            return [candidate for candidate in listed if candidate.name == "user"]
        case "workspace" | "w":
            return project
        case "all" | "a":
            return listed
        case "":
            existing = [candidate for candidate in project if candidate.exists]
            return existing if len(existing) > 0 else [candidate for candidate in listed if candidate.name == "user"]
        case _:
            return VaultProblem(status=400, message=f"""There is no place called {source} to load from.""")


# Which secrets the command's own parameters select: its exact selectors through the command's filter, and its search terms by the command's
# rule, that every term is found, whatever its case, somewhere in the labels of the secret or its login.
def match_handed(body: object, working_directory: str) -> LoadMatch | VaultProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    base, custom, source = payload.get("base", working_directory), payload.get("custom", ""), payload.get("source", "")
    login_name, secret_name = payload.get("login_name"), payload.get("secret_name")
    if not isinstance(base, str) or not isinstance(custom, str) or not isinstance(source, str):
        return VaultProblem(status=400, message="`base`, `custom` and `source` must be text.")
    opened = open_sources(base_directory=base, custom=custom)
    match opened:
        case VaultProblem():
            return opened
        case list():
            read = _sources_read(opened=opened, base_directory=base, custom=custom, source=source)
    match read:
        case VaultProblem():
            return read
        case list():
            selectors = SecretSelectors(
                login_name=clean_optional_selector(login_name if isinstance(login_name, str) else None),
                secret_name=clean_optional_selector(secret_name if isinstance(secret_name, str) else None),
                tags=clean_selector_values(texts(payload.get("tags"))),
                login_tags=clean_selector_values(texts(payload.get("login_tags"))),
                secret_tags=clean_selector_values(texts(payload.get("secret_tags"))),
                scopes=clean_selector_values(texts(payload.get("scopes"))),
                keys=clean_selector_values(texts(payload.get("keys"))),
            )
            terms = tuple(term.casefold() for term in texts(payload.get("terms")) if term.strip())
    names = [candidate.name for candidate in read]
    if len(terms) == 0 and not selectors.has_any():
        return {"asked": False, "read": names, "picks": []}
    picks: list[LoadPick] = [
        {"source": source_read.name, "entry": candidate.entry_index, "secret": candidate.secret_index}
        for source_read in read
        for candidate in filter_secret_candidates(source_read.candidates, selectors)
        if all(any(term in value.casefold() for value in candidate.searchable_values) for term in terms)
    ]
    return {"asked": True, "read": names, "picks": picks}


# One value as text, for the page to show or copy when the person asks for it. It is the text the terminal would get under that name.
def read_load_value(body: object, working_directory: str) -> LoadValue | VaultProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    base, custom, source, version = payload.get("base", working_directory), payload.get("custom", ""), payload.get("source"), payload.get("version")
    entry, secret, name = payload.get("entry"), payload.get("secret"), payload.get("name")
    if not isinstance(base, str) or not isinstance(custom, str) or not isinstance(source, str) or not isinstance(version, str) or not isinstance(name, str):
        return VaultProblem(status=400, message="`base`, `custom`, `source`, `version` and `name` must be text.")
    opened = open_sources(base_directory=base, custom=custom)
    match opened:
        case VaultProblem():
            return opened
        case list():
            found = next((candidate for candidate in opened if candidate.name == source), None)
    if found is None:
        return VaultProblem(status=404, message=f"""There is no vault file called {source} for this folder.""")
    if found.version != version:
        return VaultProblem(status=409, message=MOVED_ON)
    held = next((candidate for candidate in found.candidates if candidate.entry_index == entry and candidate.secret_index == secret), None)
    if held is None or name not in held.key_values:
        return VaultProblem(status=404, message=GONE)
    return {"text": render_secret_value(held.key_values[name])}
