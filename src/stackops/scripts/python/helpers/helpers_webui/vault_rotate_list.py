import hashlib
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_candidates import SecretCandidate, SecretSelectors, build_secret_candidates, filter_secret_candidates
from stackops.scripts.python.helpers.helpers_webui.vault_file_constants import VAULT_DUE_SOON_DAYS
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_views import vault_sources
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file

# How a secret stands against its own record: `unrecorded` keeps no date and no interval, `undated` an interval without a date that can be read,
# `unscheduled` a date without an interval.
type VaultRotateState = Literal["due", "soon", "fine", "unscheduled", "undated", "unrecorded"]
type VaultRotateSourceKind = Literal["workspace", "user", "all"]

SOURCE_KINDS: dict[str, VaultRotateSourceKind] = {"": "all", "all": "all", "a": "all", "workspace": "workspace", "w": "workspace", "user": "user", "u": "user"}


# What whoever opened the view asked for, in the command's own terms: which files to look in, the words that must all be found, and the exact
# selectors. The view lists every secret either way; these only say which of them the command would have matched.
@dataclass(frozen=True)
class VaultRotateWanted:
    kind: VaultRotateSourceKind
    terms: tuple[str, ...]
    selectors: SecretSelectors


class VaultRotateValue(TypedDict):
    key: str
    json: bool


# One secret as the view lists it: names and its rotation record, never a value. `index` and `secret_index` are its place in the file, which
# only mean this secret while the file is at the `version` its file is listed with. `age` is the days since it was last replaced, None without
# a date that can be read; `every` is 0 when no interval is set; `due` is the day the interval runs out, empty when that cannot be worked out.
# `search` is everything the command itself searches through, in lower case.
class VaultRotateSecret(TypedDict):
    source: str
    index: int
    secret_index: int
    login: str
    account: str
    url: str
    secret: str
    description: str
    values: list[VaultRotateValue]
    last: str
    every: int
    age: int | None
    due: str
    owner: str
    state: VaultRotateState
    search: str


class VaultRotateFile(TypedDict):
    source: str
    path: str
    exists: bool
    version: str
    problem: str


# `matched` holds the places in `secrets` of the ones that fit what was asked for, and is None when nothing was asked for.
class VaultRotateView(TypedDict):
    today: str
    soon_days: int
    files: list[VaultRotateFile]
    secrets: list[VaultRotateSecret]
    matched: list[int] | None


def read_rotate_view(base_directory: str, wanted: VaultRotateWanted) -> VaultRotateView | VaultProblem:
    try:
        sources = vault_sources(base_directory)
    except ValueError as error:
        return VaultProblem(status=400, message=str(error))
    today = date.today()
    files: list[VaultRotateFile] = []
    candidates: list[SecretCandidate] = []
    for name, path in sources:
        if not path.is_file():
            files.append({"source": name, "path": str(path), "exists": False, "version": "", "problem": ""})
            continue
        try:
            version = hashlib.sha256(path.read_bytes()).hexdigest()
            found = build_secret_candidates(load_secrets_file(path))
        except SecretsSchemaError as error:
            files.append({"source": name, "path": str(path), "exists": True, "version": "", "problem": str(error)})
            continue
        except OSError as error:
            files.append({"source": name, "path": str(path), "exists": True, "version": "", "problem": f"""It could not be opened: {error.strerror or error}."""})
            continue
        files.append({"source": name, "path": str(path), "exists": True, "version": version, "problem": ""})
        candidates.extend(replace(candidate, source_name=name, source_path=path) for candidate in found)

    matched: list[int] | None = None
    terms = tuple(term.casefold() for term in wanted.terms if term.strip())
    if terms or wanted.selectors.has_any() or wanted.kind != "all":
        in_reach = [candidate for candidate in candidates if wanted.kind == "all" or (candidate.source_name or "").split(":")[0] == wanted.kind]
        chosen = {id(candidate) for candidate in filter_secret_candidates(in_reach, wanted.selectors)}
        matched = [
            position
            for position, candidate in enumerate(candidates)
            if id(candidate) in chosen and all(any(term in value.casefold() for value in candidate.searchable_values) for term in terms)
        ]
    return {
        "today": today.isoformat(),
        "soon_days": VAULT_DUE_SOON_DAYS,
        "files": files,
        "secrets": [_secret_view(candidate=candidate, today=today) for candidate in candidates],
        "matched": matched,
    }


def _secret_view(candidate: SecretCandidate, today: date) -> VaultRotateSecret:
    login = candidate.login_entry
    secret = login["secrets"][candidate.secret_index]
    rotation = secret.get("rotation", {})
    last = rotation.get("lastRotated", "")
    every = rotation.get("rotateEveryDays", 0)
    try:
        replaced_on = datetime.fromisoformat(last).date() if last else None
    except ValueError:
        replaced_on = None
    age = None if replaced_on is None else (today - replaced_on).days
    state: VaultRotateState
    if age is None:
        state = "undated" if every > 0 else "unrecorded"
    elif every == 0:
        state = "unscheduled"
    else:
        state = "due" if age > every else "soon" if every - age <= VAULT_DUE_SOON_DAYS else "fine"
    return {
        "source": candidate.source_name or "",
        "index": candidate.entry_index,
        "secret_index": candidate.secret_index,
        "login": candidate.login_name,
        "account": login.get("accountName", ""),
        "url": login.get("url", ""),
        "secret": candidate.secret_name,
        "description": secret.get("description", login.get("description", "")),
        "values": [{"key": key, "json": not isinstance(value, str)} for key, value in candidate.key_values.items()],
        "last": last,
        "every": every,
        "age": age,
        "due": "" if replaced_on is None or every == 0 else (replaced_on + timedelta(days=every)).isoformat(),
        "owner": rotation.get("owner", ""),
        "state": state,
        "search": "\n".join(candidate.searchable_values).casefold(),
    }
