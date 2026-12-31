import hashlib
import os
import platform
import shutil
from dataclasses import dataclass, replace
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_candidates import SecretCandidate, build_secret_candidates
from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_validation import is_valid_env_name
from stackops.scripts.python.helpers.helpers_webui.runs import build_run_environment
from stackops.scripts.python.helpers.helpers_webui.vault_file_problem import vault_problem_line
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_load_constants import CUSTOM_SOURCE, WINDOWS_SHELLS, TerminalHolds
from stackops.scripts.python.helpers.helpers_webui.vault_views import vault_sources
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file
from stackops.secrets.models import SecretRotation
from stackops.secrets.search import render_secret_value


# One vault file as `devops vault load` reads it: each secret of each login is one thing it can load, a "candidate" in the command's code.
# `version` is the hash of the file as read and `problem` says why a file that is there could not be read.
@dataclass(frozen=True)
class OpenedSource:
    name: str
    path: Path
    exists: bool
    version: str
    problem: str
    candidates: list[SecretCandidate]


# One value of a secret, without the value. `fits` says a terminal can take the name. Two values of the same name anywhere in the list are
# equal exactly when their `group` is the same, which lets the page tell a clash from a repeat without ever holding a value.
class LoadValueView(TypedDict):
    name: str
    fits: bool
    json: bool
    group: int
    terminal: TerminalHolds


# `words` is everything the command's search terms look through for this secret: labels of the login and the secret, never a value.
class LoadSecretView(TypedDict):
    entry: int
    secret: int
    login: str
    account: str
    description: str
    login_tags: list[str]
    name: str
    tags: list[str]
    scopes: list[str]
    note: str
    rotation: SecretRotation | None
    words: list[str]
    values: list[LoadValueView]


class LoadSourceView(TypedDict):
    name: str
    path: str
    exists: bool
    version: str
    problem: str
    secrets: list[LoadSecretView]


# The terminal a load would start: the shell it opens, empty when this machine names none, and the folder it opens in.
class LoadTerminalView(TypedDict):
    shell: str
    folder: str


class LoadListing(TypedDict):
    terminal: LoadTerminalView
    sources: list[LoadSourceView]


# The files `--source all` reads from `base_directory`, then the file of the person's own choosing when `custom` names one that is not among them.
def open_sources(base_directory: str, custom: str) -> list[OpenedSource] | VaultProblem:
    try:
        places = list(vault_sources(base_directory))
    except ValueError as error:
        return VaultProblem(status=400, message=str(error))
    chosen = custom_path(base_directory=base_directory, custom=custom)
    if chosen is not None and all(path != chosen for _name, path in places):
        places.append((CUSTOM_SOURCE, chosen))
    return [_open_source(name=name, path=path) for name, path in places]


# The path `--custom-path` would read for what was typed: relative text is taken from the folder the terminal starts in, as the command does.
def custom_path(base_directory: str, custom: str) -> Path | None:
    if custom.strip() == "":
        return None
    typed = Path(os.path.expanduser(custom.strip()))
    return typed if typed.is_absolute() else Path(os.path.expanduser(base_directory)) / typed


def _open_source(name: str, path: Path) -> OpenedSource:
    if not path.is_file():
        return OpenedSource(name=name, path=path, exists=False, version="", problem="", candidates=[])
    try:
        version = hashlib.sha256(path.read_bytes()).hexdigest()
    except OSError as error:
        return OpenedSource(name=name, path=path, exists=True, version="", problem=f"""This account could not open the file. The machine said: {error.strerror or error}.""", candidates=[])
    try:
        secrets_file = load_secrets_file(path)
    except SecretsSchemaError as error:
        return OpenedSource(name=name, path=path, exists=True, version=version, problem=vault_problem_line(message=str(error), path=path), candidates=[])
    except UnicodeDecodeError:
        return OpenedSource(name=name, path=path, exists=True, version=version, problem="The file is not text, so it cannot be a vault file.", candidates=[])
    candidates = [replace(candidate, source_name=name, source_path=path) for candidate in build_secret_candidates(secrets_file)]
    return OpenedSource(name=name, path=path, exists=True, version=version, problem="", candidates=candidates)


# The shell a terminal opens with: the person's own on macOS and Linux, PowerShell on Windows. Empty when there is none to be found.
def terminal_shell() -> str:
    if platform.system() == "Windows":
        return next((found for name in WINDOWS_SHELLS if (found := shutil.which(name)) is not None), "")
    return shutil.which(os.environ.get("SHELL", "")) or ""


# Everything the load view lists on arrival. No value leaves this process: a value is only compared, with the others of its name and with what
# a terminal started by the web UI already holds under that name.
def read_listing(base_directory: str, custom: str) -> LoadListing | VaultProblem:
    opened = open_sources(base_directory=base_directory, custom=custom)
    match opened:
        case VaultProblem():
            return opened
        case list():
            terminal = build_run_environment(interactive=True)
            groups: dict[str, list[str]] = {}
    return {
        "terminal": {"shell": terminal_shell(), "folder": str(Path(os.path.expanduser(base_directory)))},
        "sources": [
            {
                "name": source.name, "path": str(source.path), "exists": source.exists, "version": source.version, "problem": source.problem,
                "secrets": [_secret_view(candidate=candidate, groups=groups, terminal=terminal) for candidate in source.candidates],
            }
            for source in opened
        ],
    }


def _secret_view(candidate: SecretCandidate, groups: dict[str, list[str]], terminal: dict[str, str]) -> LoadSecretView:
    record = candidate.login_entry["secrets"][candidate.secret_index]
    return {
        "entry": candidate.entry_index,
        "secret": candidate.secret_index,
        "login": candidate.login_name,
        "account": candidate.login_entry.get("accountName", ""),
        "description": candidate.login_entry.get("description", ""),
        "login_tags": list(candidate.login_tags),
        "name": candidate.secret_name,
        "tags": list(candidate.secret_tags),
        "scopes": list(candidate.scopes),
        "note": record.get("description", ""),
        "rotation": record.get("rotation"),
        "words": list(candidate.searchable_values),
        "values": [_value_view(name=name, value=value, groups=groups, terminal=terminal) for name, value in candidate.key_values.items()],
    }


def _value_view(name: str, value: object, groups: dict[str, list[str]], terminal: dict[str, str]) -> LoadValueView:
    text = render_secret_value(value)
    seen = groups.setdefault(name, [])
    if text not in seen:
        seen.append(text)
    holds: TerminalHolds = "absent" if name not in terminal else "same" if terminal[name] == text else "other"
    return {"name": name, "fits": is_valid_env_name(name), "json": not isinstance(value, str), "group": seen.index(text), "terminal": holds}
