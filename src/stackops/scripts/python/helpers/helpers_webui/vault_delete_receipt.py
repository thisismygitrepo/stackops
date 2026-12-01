from stackops.scripts.python.helpers.helpers_webui.vault_delete_constants import VAULT_READERS, VaultRemovalStatus
from stackops.scripts.python.helpers.helpers_webui.vault_delete_model import (
    FilePicks,
    SecretPick,
    VaultCounts,
    VaultCutOff,
    VaultFileReceipt,
    VaultKeptName,
    VaultRemovalReceipt,
    VaultRemovedLogin,
)
from stackops.scripts.python.helpers.helpers_webui.vault_views import vault_sources
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file
from stackops.secrets.models import Login, SecretsFile


# What removing the ticked things does, in the command's own terms and without a value: per file what goes and what that leaves, then what it
# means beyond the files. It is worked out from the files as they were read, so the same account serves before the removal and after it.
def describe_removal(base_directory: str, files: list[FilePicks], status: VaultRemovalStatus, stopped: str) -> VaultRemovalReceipt:
    picked = {file.source: file for file in files}
    # Every vault file the page lists, the ones nothing is ticked in too: a name that goes from one file may still be held in another.
    held: list[tuple[str, SecretsFile, dict[tuple[int, int], SecretPick]]] = []
    for source, path in vault_sources(base_directory):
        if source in picked:
            held.append((source, picked[source].secrets_file, {(pick.login, pick.secret): pick for pick in picked[source].picks}))
        elif path.is_file():
            try:
                held.append((source, load_secrets_file(path), {}))
            except SecretsSchemaError:
                continue
    names_gone: list[str] = []
    names_kept: list[VaultKeptName] = []
    for name in dict.fromkeys(key for file in files for pick in file.picks for key in pick.keys):
        stays = [
            (source, login["name"], secret["name"])
            for source, secrets_file, picks in held
            for login_index, login in enumerate(secrets_file["entries"])
            for secret_index, secret in enumerate(login["secrets"])
            if name in secret["keyValues"] and ((login_index, secret_index) not in picks or name not in picks[(login_index, secret_index)].keys)
        ]
        if len(stays) == 0:
            names_gone.append(name)
        else:
            names_kept.append({"name": name, "source": stays[0][0], "login": stays[0][1], "secret": stays[0][2]})
    return {
        "status": status,
        "files": [_describe_file(file=file) for file in files],
        "cut_off": [cut for source, secrets_file, picks in held if source == "user" for cut in _cut_off(entries=secrets_file["entries"], picks=picks)],
        "names_gone": names_gone,
        "names_kept": names_kept,
        "stopped": stopped,
    }


# The command's two rules: a login left without a secret goes too, and a file left without a login is deleted.
def _describe_file(file: FilePicks) -> VaultFileReceipt:
    entries = file.secrets_file["entries"]
    logins: list[VaultRemovedLogin] = []
    for index in dict.fromkeys(pick.login for pick in file.picks):
        picks = [pick for pick in file.picks if pick.login == index]
        logins.append({
            "index": index,
            "name": entries[index]["name"],
            "account": entries[index].get("accountName", ""),
            "whole": sum(1 for pick in picks if pick.whole) == len(entries[index]["secrets"]),
            "secrets": [{"index": pick.secret, "name": entries[index]["secrets"][pick.secret]["name"], "whole": pick.whole, "keys": list(pick.keys)} for pick in picks],
        })
    goes: VaultCounts = {
        "logins": sum(1 for login in logins if login["whole"]),
        "secrets": sum(1 for pick in file.picks if pick.whole),
        "values": sum(len(pick.keys) for pick in file.picks),
    }
    left: VaultCounts = {
        "logins": len(entries) - goes["logins"],
        "secrets": sum(len(login["secrets"]) for login in entries) - goes["secrets"],
        "values": sum(len(secret["keyValues"]) for login in entries for secret in login["secrets"]) - goes["values"],
    }
    return {"source": file.source, "path": str(file.path), "logins": logins, "file_removed": left["logins"] == 0, "goes": goes, "left": left}


# The tools of StackOps' own that are left with nothing to read: each one that finds what it needs in the person's file now and would not
# once the ticked things are gone.
def _cut_off(entries: list[Login], picks: dict[tuple[int, int], SecretPick]) -> list[VaultCutOff]:
    cuts: list[VaultCutOff] = []
    for reader in VAULT_READERS:
        read = [
            (login_index, secret_index)
            for login_index, login in enumerate(entries)
            for secret_index, secret in enumerate(login["secrets"])
            if login["name"] == reader.login and all(key in secret["keyValues"] for key in reader.keys)
        ]
        if len(read) > 0 and all(place in picks and any(key in picks[place].keys for key in reader.keys) for place in read):
            cuts.append({"tool": reader.tool, "login": reader.login, "left": reader.left, "why": reader.why})
    return cuts
