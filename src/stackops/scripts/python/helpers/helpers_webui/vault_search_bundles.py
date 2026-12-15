import hashlib
from collections import Counter
from dataclasses import dataclass, replace
from datetime import date, datetime
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_candidates import SecretCandidate, build_secret_candidates
from stackops.scripts.python.helpers.helpers_webui.vault_file_constants import VAULT_DUE_SOON_DAYS, VaultRotationState
from stackops.scripts.python.helpers.helpers_webui.vault_file_problem import explain_vault_problem
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_views import vault_sources
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file
from stackops.secrets.models import Login, SecretRecord


# One of a value's two labels: its name, and whether it is kept as JSON rather than as text. Never the value.
class VaultSearchKey(TypedDict):
    name: str
    json: bool


# Something the command searches that is not in a bundle's own line: what the login or the secret is for, an address, a detail the person
# added. `own` says the label is the person's own word for a detail, which the command searches as well.
class VaultSearchNote(TypedDict):
    label: str
    text: str
    own: bool


# `age` is the days since the secret was last replaced and -1 when no date can be read; `every` is the days between replacements, 0 when unset.
class VaultSearchRotation(TypedDict):
    last: str
    every: int
    age: int
    owner: str
    state: VaultRotationState


# A secret inside a login, which is what `devops vault search` matches, as labels only. `index` is the login's place in its file and `secret`
# the secret's place in the login; `id` is both with the file's name, and only means the same bundle while the file is the same.
class VaultSearchBundle(TypedDict):
    id: str
    source: str
    index: int
    secret: int
    login: str
    account: str
    login_tags: list[str]
    name: str
    tags: list[str]
    scopes: list[str]
    keys: list[VaultSearchKey]
    notes: list[VaultSearchNote]
    rotation: VaultSearchRotation | None


# `version` is the hash of the file as it was read and empty for a missing one. `problem` says why a file could not be read, in the words
# the vault file page uses, and `where` the place in the file it points at; both are empty for a file that reads.
class VaultSearchFile(TypedDict):
    name: str
    path: str
    exists: bool
    version: str
    problem: str
    where: str


class VaultSearchView(TypedDict):
    files: list[VaultSearchFile]
    bundles: list[VaultSearchBundle]


# The vault files of a folder as read just now, with the command's own candidates of every file that reads.
@dataclass(frozen=True)
class OpenedSearch:
    files: list[VaultSearchFile]
    candidates: list[SecretCandidate]


def bundle_id(candidate: SecretCandidate) -> str:
    return f"""{candidate.source_name}\n{candidate.entry_index}\n{candidate.secret_index}"""


# The files `devops vault search --source all` reads from `base_directory`, each read once. They are read on every call, which takes a few
# milliseconds for some hundreds of secrets, so what is searched is always what the files hold now.
def open_search(base_directory: str) -> OpenedSearch | VaultProblem:
    try:
        sources = vault_sources(base_directory)
    except ValueError as error:
        return VaultProblem(status=400, message=str(error))
    files: list[VaultSearchFile] = []
    candidates: list[SecretCandidate] = []
    for name, path in sources:
        if not path.is_file():
            files.append({"name": name, "path": str(path), "exists": False, "version": "", "problem": "", "where": ""})
            continue
        # A file that cannot be opened, or is not text, is answered the way the list of logins answers it (vault_views.py): the Vault page
        # reads both and shows them as one, so the two have to agree on which files read and on their versions.
        try:
            version = hashlib.sha256(path.read_bytes()).hexdigest()
        except OSError as error:
            files.append({
                "name": name, "path": str(path), "exists": True, "version": "", "where": "",
                "problem": f"""This account could not open the file. The machine said: {error.strerror or error}.""",
            })
            continue
        try:
            secrets_file = load_secrets_file(path)
        except SecretsSchemaError as error:
            finding = explain_vault_problem(message=str(error), path=path)
            files.append({"name": name, "path": str(path), "exists": True, "version": version, "problem": finding["what"], "where": finding["where"]})
            continue
        except UnicodeDecodeError:
            files.append({"name": name, "path": str(path), "exists": True, "version": version, "problem": "The file is not text, so it cannot be a vault file.", "where": ""})
            continue
        files.append({"name": name, "path": str(path), "exists": True, "version": version, "problem": "", "where": ""})
        candidates.extend(replace(candidate, source_name=name, source_path=path) for candidate in build_secret_candidates(secrets_file))
    return OpenedSearch(files=files, candidates=candidates)


def read_search_bundles(base_directory: str) -> VaultSearchView | VaultProblem:
    opened = open_search(base_directory)
    match opened:
        case VaultProblem():
            return opened
        case OpenedSearch():
            today = date.today()
            return {"files": opened.files, "bundles": [_bundle_view(candidate=candidate, today=today) for candidate in opened.candidates]}


def _bundle_view(candidate: SecretCandidate, today: date) -> VaultSearchBundle:
    login = candidate.login_entry
    secret = login["secrets"][candidate.secret_index]
    account = login.get("accountName", "")
    notes = [*_login_notes(login), *_secret_notes(secret)]
    # Whatever else the command searches that has no name here still shows as a reason for a match.
    named = Counter([
        candidate.login_name, account, *candidate.login_tags, candidate.secret_name, *candidate.secret_tags, *candidate.scopes, *candidate.key_values,
        *(note["text"] for note in notes), *(note["label"] for note in notes if note["own"]),
    ])
    notes.extend({"label": "Also on it", "text": text, "own": False} for text in (Counter(candidate.searchable_values) - named).elements())
    return {
        "id": bundle_id(candidate),
        "source": candidate.source_name or "",
        "index": candidate.entry_index,
        "secret": candidate.secret_index,
        "login": candidate.login_name,
        "account": account,
        "login_tags": list(candidate.login_tags),
        "name": candidate.secret_name,
        "tags": list(candidate.secret_tags),
        "scopes": list(candidate.scopes),
        "keys": [{"name": name, "json": not isinstance(value, str)} for name, value in candidate.key_values.items()],
        "notes": notes,
        "rotation": _rotation_view(secret=secret, today=today),
    }


def _login_notes(login: Login) -> list[VaultSearchNote]:
    fixed = (("What the login is for", login.get("description")), ("Address", login.get("url")), ("Email", login.get("email")), ("Username", login.get("username")))
    return [
        *({"label": label, "text": text, "own": False} for label, text in fixed if text is not None),
        *({"label": label, "text": text, "own": True} for label, text in login.get("metadata", {}).items()),
    ]


def _secret_notes(secret: SecretRecord) -> list[VaultSearchNote]:
    description = secret.get("description")
    return [
        *([] if description is None else [VaultSearchNote(label="What the secret is for", text=description, own=False)]),
        *({"label": label, "text": text, "own": True} for label, text in secret.get("metadata", {}).items()),
    ]


# Where a secret stands against its own replacement interval, worked out the way the vault file page does it.
def _rotation_view(secret: SecretRecord, today: date) -> VaultSearchRotation | None:
    if "rotation" not in secret:
        return None
    rotation = secret["rotation"]
    last = rotation.get("lastRotated", "")
    every = rotation.get("rotateEveryDays", 0)
    try:
        age = (today - datetime.fromisoformat(last).date()).days if last else -1
    except ValueError:
        age = -1
    state: VaultRotationState = (
        "undated" if age < 0 else "unscheduled" if every == 0 else "due" if age > every else "soon" if every - age <= VAULT_DUE_SOON_DAYS else "fine"
    )
    return {"last": last, "every": every, "age": age, "owner": rotation.get("owner", ""), "state": state}
