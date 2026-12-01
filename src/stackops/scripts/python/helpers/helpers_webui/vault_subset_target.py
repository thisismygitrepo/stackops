import hashlib
import os
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_subset_constants import SUBSET_COPY_NAME, SUBSET_FREE_NAME_TRIES, VaultSubsetBlock, VaultSubsetTargetState
from stackops.scripts.python.helpers.helpers_webui.vault_subset_source import typed_vault_path
from stackops.scripts.python.helpers.helpers_webui.vault_views import vault_sources
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file
from stackops.secrets.models import Login


# One login the file at the place holds now, by its labels. `twins` are the places, in the file being copied from, of logins that are the
# same as this one in everything, values included: the comparing is done here, so no value is sent for it.
class VaultSubsetHeld(TypedDict):
    name: str
    account: str
    secrets: int
    values: int
    twins: list[int]


# The place a copy is to be written to, as it stands now. `block` says why nothing can be written there and `blocker` what stands in the way.
# `makes` is the folder that is made along with the file, when it is not there yet. `listed` is the name the Vault page gives the file when it
# is one of its own, `free_name` a name beside a file that is already there which nothing has yet, and `inside` the file a folder would get.
# `version` is the hash of the file being copied from as it was read for `twins`: empty where there are none to tell, or that file could
# not be read.
class VaultSubsetTarget(TypedDict):
    path: str
    state: VaultSubsetTargetState
    block: VaultSubsetBlock
    blocker: str
    makes: str
    same_version: bool
    listed: str
    holds: list[VaultSubsetHeld]
    free_name: str
    inside: str
    size: int
    modified: float | None
    version: str


def look_at_subset_target(base_directory: str, source_path: Path, text: str) -> VaultSubsetTarget | VaultProblem:
    if text.strip() == "":
        return VaultProblem(status=400, message="Say where the copy goes.")
    path = typed_vault_path(base_directory=base_directory, text=text)
    found: VaultSubsetTarget = {
        "path": str(path), "state": "free", "block": "", "blocker": "", "makes": "", "same_version": False, "listed": "", "holds": [],
        "free_name": "", "inside": "", "size": 0, "modified": None, "version": "",
    }
    try:
        listed = next((name for name, listed_path in vault_sources(base_directory) if listed_path.resolve(strict=False) == path.resolve(strict=False)), "")
    except ValueError:
        listed = ""
    found["listed"] = listed
    if path.resolve(strict=False) == source_path.resolve(strict=False):
        return {**found, "state": "same"}
    if path.is_dir():
        return {**found, "state": "folder", "inside": str(path / SUBSET_COPY_NAME)}
    if not path.exists():
        standing = next(parent for parent in path.parents if parent.exists())
        block: VaultSubsetBlock = "not-folder" if not standing.is_dir() else "" if os.access(standing, os.W_OK | os.X_OK) else "folder"
        return {**found, "block": block, "blocker": "" if block == "" else str(standing), "makes": "" if path.parent.exists() else str(path.parent)}
    numbered = (path.with_name(f"""{path.stem}-{number}{path.suffix}""") for number in range(2, SUBSET_FREE_NAME_TRIES + 2))
    measured = path.stat()
    taken: VaultSubsetTarget = {
        **found, "state": "other", "block": "" if os.access(path, os.W_OK) else "file", "blocker": "" if os.access(path, os.W_OK) else str(path),
        "free_name": next((str(candidate) for candidate in numbered if not candidate.exists()), ""), "size": measured.st_size, "modified": measured.st_mtime,
    }
    try:
        there = load_secrets_file(path)
    except (SecretsSchemaError, OSError, UnicodeDecodeError):
        return taken
    try:
        version = hashlib.sha256(source_path.read_bytes()).hexdigest()
        source_file = load_secrets_file(source_path)
    except (SecretsSchemaError, OSError, UnicodeDecodeError):
        return {**taken, "state": "vault", "holds": [_held(login=login, source_entries=[]) for login in there["entries"]]}
    return {
        **taken, "state": "vault", "same_version": source_file["version"] == there["version"], "version": version,
        "holds": [_held(login=login, source_entries=source_file["entries"]) for login in there["entries"]],
    }


def _held(login: Login, source_entries: list[Login]) -> VaultSubsetHeld:
    return {
        "name": login["name"], "account": login.get("accountName", ""), "secrets": len(login["secrets"]),
        "values": sum(len(secret["keyValues"]) for secret in login["secrets"]),
        "twins": [index for index, candidate in enumerate(source_entries) if candidate == login],
    }
