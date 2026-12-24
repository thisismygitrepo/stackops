import hashlib
from datetime import date, timedelta
from pathlib import Path
from typing import Literal, TypedDict, cast

import typer

from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_candidates import SecretCandidate, build_secret_candidates
from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_rotate import _apply_rotation  # pyright: ignore[reportPrivateUsage]
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_views import vault_sources
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file
from stackops.secrets.lock import LockedSecretsFile, lock_secrets_file
from stackops.secrets.models import SecretRotation
from stackops.secrets.search import render_secret_value

MOVED_ON = "The vault file has changed since this view read it."
GONE = "That secret is no longer where it was in the vault file."

type ReplacementInterval = int | Literal["kept", "none"]


class VaultRotatePresent(TypedDict):
    text: str
    json: bool


# What a replacement did. `replaced` are the values that were given a new one; `same` are the ones whose new value was what the secret already
# held, which the command leaves alone. `status` is `validated` for a trial that wrote nothing. `due` is empty when no interval is set.
class VaultRotated(TypedDict):
    status: Literal["rotated", "validated"]
    login: str
    secret: str
    source: str
    path: str
    replaced: list[str]
    same: list[str]
    last: str
    every: int
    due: str


def _find_file(base_directory: str, source: str) -> Path | VaultProblem:
    try:
        path = dict(vault_sources(base_directory)).get(source)
    except ValueError as error:
        return VaultProblem(status=400, message=str(error))
    if path is None:
        return VaultProblem(status=404, message=f"""There is no vault file called {source} for this folder.""")
    return path


# A secret is named by its file and its place there, together with the version of the file the view was shown: a place only means the same
# secret while the file is the same.
def _find_secret(path: Path, version: str, index: int, secret_index: int) -> SecretCandidate | VaultProblem:
    try:
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != version:
            return VaultProblem(status=409, message=MOVED_ON)
        candidates = build_secret_candidates(load_secrets_file(path))
    except SecretsSchemaError as error:
        return VaultProblem(status=422, message=str(error))
    except OSError as error:
        return VaultProblem(status=422, message=f"""The vault file could not be opened: {error.strerror or error}.""")
    for candidate in candidates:
        if candidate.entry_index == index and candidate.secret_index == secret_index:
            return candidate
    return VaultProblem(status=404, message=GONE)


# One value as it is now, for the person who asked to see it or to copy it before it is replaced.
def read_present_value(base_directory: str, source: str, version: str, index: str, secret_index: str, key: str) -> VaultRotatePresent | VaultProblem:
    if not index.isdecimal() or not secret_index.isdecimal():
        return VaultProblem(status=400, message="`index` and `secret_index` must be whole numbers.")
    path = _find_file(base_directory=base_directory, source=source)
    match path:
        case VaultProblem():
            return path
        case Path():
            found = _find_secret(path=path, version=version, index=int(index), secret_index=int(secret_index))
    match found:
        case VaultProblem():
            return found
        case SecretCandidate():
            if key not in found.key_values:
                return VaultProblem(status=404, message=f"""That secret holds no value called {key}.""")
            value = found.key_values[key]
            return {"text": render_secret_value(value), "json": not isinstance(value, str)}


# Replaces the values given in `values` with `devops vault rotate`'s own code, and records `date` as the day of the replacement. When `every` is
# sent it becomes how often the secret is to be replaced, in the same write, and a null `every` takes the interval away. With `dry_run`
# everything is checked and nothing is written.
def save_rotation(body: object) -> VaultRotated | VaultProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    base_directory, source, version = payload.get("base"), payload.get("source"), payload.get("version")
    index, secret_index, values, recorded, every, dry_run = payload.get("index"), payload.get("secret_index"), payload.get("values"), payload.get("date"), payload.get("every"), payload.get("dry_run")
    if not isinstance(base_directory, str) or not isinstance(source, str) or not isinstance(version, str):
        return VaultProblem(status=400, message="`base`, `source` and `version` must be text.")
    if not isinstance(index, int) or isinstance(index, bool) or not isinstance(secret_index, int) or isinstance(secret_index, bool):
        return VaultProblem(status=400, message="`index` and `secret_index` must be whole numbers.")
    if not isinstance(dry_run, bool):
        return VaultProblem(status=400, message="`dry_run` must be true or false.")
    if not isinstance(values, dict) or len(cast(dict[object, object], values)) == 0:
        return VaultProblem(status=422, message="Give at least one value a new one. Nothing was saved.")
    replacements = cast(dict[str, object], values)
    if not isinstance(recorded, str):
        return VaultProblem(status=400, message="`date` must be text.")
    try:
        recorded_on = date.fromisoformat(recorded)
    except ValueError:
        return VaultProblem(status=422, message="The date of the replacement is not a date. Nothing was saved.")
    if recorded_on > date.today():
        return VaultProblem(status=422, message="The date of the replacement is in the future. Nothing was saved.")
    if "every" in payload and every is not None and (not isinstance(every, int) or isinstance(every, bool) or every < 1):
        return VaultProblem(status=422, message="How often it is replaced takes a whole number of days, 1 or more. Nothing was saved.")

    path = _find_file(base_directory=base_directory, source=source)
    match path:
        case VaultProblem():
            return path
        case Path():
            pass
    interval: ReplacementInterval = "kept" if "every" not in payload else "none" if every is None else cast(int, every)
    with lock_secrets_file(path) as locked:
        return _rotate_in_file(
            locked=locked, source=source, version=version, index=index, secret_index=secret_index, replacements=replacements,
            recorded_on=recorded_on, interval=interval, dry_run=dry_run,
        )


def _rotate_in_file(
    *, locked: LockedSecretsFile, source: str, version: str, index: int, secret_index: int, replacements: dict[str, object],
    recorded_on: date, interval: ReplacementInterval, dry_run: bool,
) -> VaultRotated | VaultProblem:
    candidate = _find_secret(path=locked.path, version=version, index=index, secret_index=secret_index)
    match candidate:
        case VaultProblem():
            return candidate
        case SecretCandidate():
            pass
    unknown = [key for key in replacements if key not in candidate.key_values]
    if unknown:
        return VaultProblem(status=422, message=f"""This secret holds no value called {", ".join(unknown)}. Nothing was saved.""")
    same = [key for key, value in replacements.items() if candidate.key_values[key] == value]
    if len(same) == len(replacements):
        return VaultProblem(status=422, message=f"""{"That is the value" if len(same) == 1 else "Those are the values"} the secret already holds, so nothing was saved.""")

    rotation: SecretRotation = {**candidate.login_entry["secrets"][candidate.secret_index].get("rotation", {}), "lastRotated": recorded_on.isoformat()}
    match interval:
        case "kept":
            pass
        case "none":
            rotation.pop("rotateEveryDays", None)
        case int():
            rotation["rotateEveryDays"] = interval
    wanted_every = rotation.get("rotateEveryDays", 0)
    try:
        replaced = _apply_rotation(locked=locked, candidate=candidate, replacements=replacements, rotation=rotation, dry_run=dry_run)
    except typer.Exit:
        return VaultProblem(status=422, message="The vault file would not pass its check with these values, so they were not saved.")
    except SecretsSchemaError as error:
        return VaultProblem(status=422, message=f"""The vault file would not pass its check, so nothing was saved. {error}""")
    except OSError as error:
        return VaultProblem(status=422, message=f"""The vault file could not be written, so the new values were not saved: {error.strerror or error}.""")
    return {
        "status": "validated" if dry_run else "rotated",
        "login": candidate.login_name,
        "secret": candidate.secret_name,
        "source": source,
        "path": str(locked.path),
        "replaced": replaced,
        "same": same,
        "last": recorded_on.isoformat(),
        "every": wanted_every,
        "due": "" if wanted_every == 0 else (recorded_on + timedelta(days=wanted_every)).isoformat(),
    }
