from pathlib import Path
from typing import TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.vault_file_constants import VaultCopyTargetState
from stackops.scripts.python.helpers.helpers_webui.vault_file_fixes import resolve_vault_file
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_subset_copy import copy_vault_subset
from stackops.scripts.python.helpers.helpers_webui.vault_subset_target import look_at_subset_target


# The place a copy is to be written to, as it stands now. `logins` is how many a vault file there already holds, and `same_version` says its
# version is the one of the file being copied from, which adding to it needs.
class VaultCopyTarget(TypedDict):
    path: str
    state: VaultCopyTargetState
    logins: int
    same_version: bool


class VaultCopied(TypedDict):
    path: str
    copied: int
    secrets: int
    holds: int


# The two answers of /api/vault/file/copy…, in the shape they have always had. The copy view's own routes (vault_subset_routes.py) say more
# about the same things; both are worked out by the same code.
def describe_copy_target(base_directory: str, source: str, text: str) -> VaultCopyTarget | VaultProblem:
    source_path = resolve_vault_file(base_directory=base_directory, source=source)
    match source_path:
        case VaultProblem():
            return source_path
        case Path():
            found = look_at_subset_target(base_directory=base_directory, source_path=source_path, text=text)
    match found:
        case VaultProblem():
            return found
        case _:
            return {"path": found["path"], "state": found["state"], "logins": len(found["holds"]), "same_version": found["same_version"]}


def copy_vault_logins(body: object) -> VaultCopied | VaultProblem:
    done = copy_vault_subset({**cast(dict[str, object], body), "custom": ""} if isinstance(body, dict) else body)
    match done:
        case VaultProblem():
            return done
        case _:
            return {"path": done["path"], "copied": done["copied"], "secrets": done["secrets"], "holds": done["holds"]}
