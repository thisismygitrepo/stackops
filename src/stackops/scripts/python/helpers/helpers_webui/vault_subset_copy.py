import hashlib
from pathlib import Path
from typing import TypedDict, cast

import typer

from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_actions import subset_secrets_file
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_store import MOVED_ON
from stackops.scripts.python.helpers.helpers_webui.vault_subset_constants import SUBSET_BLOCK_WORDS, VaultSubsetConflict
from stackops.scripts.python.helpers.helpers_webui.vault_subset_source import resolve_subset_source
from stackops.scripts.python.helpers.helpers_webui.vault_subset_target import look_at_subset_target


# `listed` is the name the Vault page gives the file the copy went to, when it is one of its own.
class VaultSubsetCopied(TypedDict):
    path: str
    copied: int
    secrets: int
    holds: int
    listed: str


# The chosen logins, named by their places in the file as the page was shown it, written with `devops vault subset`'s own code. The file they
# come from is the one typed in `custom`, or else the one the Vault page names by `source`. `conflict` only matters when a file is already
# there: `throw-error` then refuses, `overwrite` replaces it and `append` adds to it.
def copy_vault_subset(body: object) -> VaultSubsetCopied | VaultProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    base_directory, source, version, text, conflict = payload.get("base"), payload.get("source"), payload.get("version"), payload.get("path"), payload.get("conflict")
    custom = payload.get("custom", "")
    indices_raw = payload.get("indices")
    if not isinstance(base_directory, str) or not isinstance(source, str) or not isinstance(version, str) or not isinstance(text, str) or not isinstance(custom, str):
        return VaultProblem(status=400, message="`base`, `source`, `version` and `path` must be text.")
    if not isinstance(indices_raw, list) or len(cast(list[object], indices_raw)) == 0:
        return VaultProblem(status=400, message="Choose at least one login to copy.")
    indices = [index for index in cast(list[object], indices_raw) if isinstance(index, int) and not isinstance(index, bool)]
    if len(indices) != len(cast(list[object], indices_raw)):
        return VaultProblem(status=400, message="`indices` must be whole numbers.")
    source_path = resolve_subset_source(base_directory=base_directory, source=source, custom=custom)
    match source_path:
        case VaultProblem():
            return source_path
        case Path():
            pass
    target = look_at_subset_target(base_directory=base_directory, source_path=source_path, text=text)
    match target:
        case VaultProblem():
            return target
        case _:
            pass
    if not source_path.is_file() or hashlib.sha256(source_path.read_bytes()).hexdigest() != version:
        return VaultProblem(status=409, message=MOVED_ON)
    on_conflict: VaultSubsetConflict
    match target["state"], conflict:
        case "same", _:
            return VaultProblem(status=422, message="The copy cannot go to the file it is taken from.")
        case "folder", _:
            return VaultProblem(status=422, message="That is a folder. Give the copy a file name inside it.")
        case "free", _:
            on_conflict = "throw-error"
        case _, "overwrite":
            on_conflict = "overwrite"
        case "vault", "append":
            if not target["same_version"]:
                return VaultProblem(status=422, message="The file there was written for another version of the vault, so nothing can be added to it. Replace it, or choose another place.")
            on_conflict = "append"
        case "other", "append":
            return VaultProblem(status=422, message="The file there is not a vault file, so nothing can be added to it. Replace it, or choose another place.")
        case _:
            return VaultProblem(status=409, message="A file is already there. Choose whether to add to it or replace it.")
    if target["block"] != "":
        return VaultProblem(status=422, message=f"""The copy was not made. {SUBSET_BLOCK_WORDS[target["block"]].format(blocker=target["blocker"])}""")
    try:
        receipt = subset_secrets_file(
            source_path=source_path, output_path=Path(target["path"]), on_conflict=on_conflict, preview_secrets=False,
            names=[], entry_indices=indices, all_matches=False, dry_run=False,
        )
    except typer.BadParameter as error:
        return VaultProblem(status=422, message=f"""The copy was not made. {error.message}""")
    except OSError as error:
        return VaultProblem(status=422, message=f"""The copy was not made. {error}""")
    except typer.Exit:
        return VaultProblem(status=422, message="The copy was not made. Something about the files changed in between, so look at the place again.")
    return {"path": receipt["path"], "copied": receipt["selected_entries"], "secrets": receipt["secret_bundles"], "holds": receipt["output_entries"], "listed": target["listed"]}
