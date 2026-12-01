from dataclasses import replace

import typer

from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_candidates import build_secret_candidates
from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_delete import _apply_deletion  # pyright: ignore[reportPrivateUsage]
from stackops.scripts.python.helpers.helpers_webui.vault_delete_constants import STOPPED
from stackops.scripts.python.helpers.helpers_webui.vault_delete_model import FilePicks, SecretPick, VaultCounts, VaultRemovalReceipt
from stackops.scripts.python.helpers.helpers_webui.vault_delete_picks import open_picks
from stackops.scripts.python.helpers.helpers_webui.vault_delete_receipt import describe_removal
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_store import MOVED_ON
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file


# What `devops vault delete --dry-run` answers, for everything ticked at once: nothing is written.
def plan_removal(body: object) -> VaultRemovalReceipt | VaultProblem:
    opened = open_picks(body)
    match opened:
        case VaultProblem():
            return opened
        case (base_directory, files):
            return describe_removal(base_directory=base_directory, files=files, status="planned", stopped="")


# Removes the ticked things with `devops vault delete`'s own code, one file after the other. The command keeps no copy of what it removes.
# A file that changed after the page read it is refused before anything is removed anywhere. One that changes while the removal is under way
# stops it there, and the answer then says what did go.
def remove_from_vault(body: object) -> VaultRemovalReceipt | VaultProblem:
    opened = open_picks(body)
    match opened:
        case VaultProblem():
            return opened
        case (base_directory, files):
            pass
    done: list[FilePicks] = []
    stopped = ""
    for file in files:
        finished, stopped = _remove_from_file(file=file)
        if len(finished) > 0:
            done.append(replace(file, picks=tuple(sorted(finished, key=lambda pick: (pick.login, pick.secret)))))
        if stopped:
            break
    if len(done) == 0:
        return VaultProblem(status=409, message=MOVED_ON) if stopped == STOPPED else VaultProblem(status=422, message=stopped)
    receipt = describe_removal(base_directory=base_directory, files=done, status="removed", stopped=stopped)
    # What each file holds now is read from the file itself, not worked out.
    for file, told in zip(done, receipt["files"], strict=True):
        entries = load_secrets_file(file.path)["entries"] if file.path.is_file() else []
        left: VaultCounts = {
            "logins": len(entries),
            "secrets": sum(len(login["secrets"]) for login in entries),
            "values": sum(len(secret["keyValues"]) for login in entries for secret in login["secrets"]),
        }
        told["file_removed"] = not file.path.is_file()
        told["left"] = left
    return receipt


# The command removes one kind of thing in a run: whole secrets, or the same value names from every secret it selected. So what is ticked in a
# file goes in as few runs as that allows: the secrets that lose the same names together, and the whole secrets last, since their going moves
# the places of what comes after them. Returns the picks that went, and why it stopped if it did.
def _remove_from_file(file: FilePicks) -> tuple[tuple[SecretPick, ...], str]:
    runs: dict[tuple[str, ...], list[SecretPick]] = {}
    for pick in file.picks:
        if not pick.whole:
            runs.setdefault(pick.keys, []).append(pick)
    whole = [pick for pick in file.picks if pick.whole]
    finished: list[SecretPick] = []
    for keys, picks in [*runs.items(), *([((), whole)] if len(whole) > 0 else [])]:
        places = {(pick.login, pick.secret) for pick in picks}
        try:
            secrets_file = load_secrets_file(file.path)
            # The first run starts from the file the page was shown; the later ones from what the runs before them left.
            if len(finished) == 0 and secrets_file != file.secrets_file:
                return tuple(finished), STOPPED
            candidates = tuple(candidate for candidate in build_secret_candidates(secrets_file) if (candidate.entry_index, candidate.secret_index) in places)
            if len(candidates) != len(places) or any(key not in candidate.key_values for candidate in candidates for key in keys):
                return tuple(finished), STOPPED
            _apply_deletion(secrets_path=file.path, candidates=candidates, removed_keys=keys)
        except (typer.Exit, SecretsSchemaError):
            return tuple(finished), STOPPED
        except OSError as error:
            return tuple(finished), f"""The vault file could not be written, so the rest was left as it is. {error}"""
        finished.extend(picks)
    return tuple(finished), ""
