import os
import shutil
import subprocess
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.cloud_copy_constants import REMOTES_TIMEOUT_SECONDS, VAULT_PASSWORD_KEY, WRAPPER_KINDS
from stackops.scripts.python.helpers.helpers_webui.security_locker_keys import read_locker_state
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file
from stackops.secrets.paths import SECRETS_DOFILE
from stackops.utils.cloud.default_remote import DefaultRcloneRemoteConfigError, read_default_rclone_remote
from stackops.utils.cloud.rclone import RcloneConfigError, remote_backend_type

# What stands between this machine and any upload or download: no rclone, no cloud account in rclone, or accounts that cannot be read.
type CopyProblem = Literal["no_rclone", "no_remotes", "unreadable"]


# One cloud account rclone knows. `kind` is the service behind it, as rclone calls it ("drive", "onedrive"); for an account that only wraps
# another one it is the wrapped one's service where that can be told.
class RemoteView(TypedDict):
    name: str
    kind: str


# `chosen` is the account StackOps uses when none is named, or empty when none is set or the one set is gone.
class CopyState(TypedDict):
    problem: CopyProblem | None
    detail: str
    remotes: list[RemoteView]
    chosen: str


# What locking and unlocking can use here. `typed_password` says a typed password can be handed to a run without being one of its arguments.
# `vault_passwords` names the logins of the person's own vault that `--password-name` can read unattended: the ones holding exactly one
# PASSWORD value. Only names leave this module.
class CopyLocks(TypedDict):
    gpg: bool
    own_key: bool
    typed_password: bool
    vault_passwords: list[str]
    vault_problem: str


def _remote_kind(name: str, listed_kind: str) -> str:
    if listed_kind not in WRAPPER_KINDS:
        return listed_kind
    try:
        return remote_backend_type(remote_name=name)
    except RcloneConfigError:
        return listed_kind


def read_copy_state() -> CopyState:
    state: CopyState = {"problem": None, "detail": "", "remotes": [], "chosen": ""}
    if shutil.which("rclone") is None:
        return {**state, "problem": "no_rclone"}
    try:
        listed = subprocess.run(["rclone", "listremotes", "--long"], capture_output=True, text=True, check=False, timeout=REMOTES_TIMEOUT_SECONDS)
    except (OSError, subprocess.TimeoutExpired) as error:
        return {**state, "problem": "unreadable", "detail": str(error)}
    if listed.returncode != 0:
        said = [line.strip() for line in listed.stderr.splitlines() if line.strip()]
        return {**state, "problem": "unreadable", "detail": said[-1] if said else ""}
    for line in listed.stdout.splitlines():
        name, separator, rest = line.partition(":")
        if separator == "" or name.strip() == "":
            continue
        listed_kind = rest.split()[0].lower() if rest.split() else ""
        state["remotes"].append({"name": name.strip(), "kind": _remote_kind(name=name.strip(), listed_kind=listed_kind)})
    if len(state["remotes"]) == 0:
        return {**state, "problem": "no_remotes"}
    try:
        chosen = read_default_rclone_remote()
    except DefaultRcloneRemoteConfigError:
        chosen = ""
    state["chosen"] = chosen if any(remote["name"] == chosen for remote in state["remotes"]) else ""
    return state


def _vault_password_names() -> tuple[list[str], str]:
    if not SECRETS_DOFILE.is_file():
        return [], ""
    try:
        entries = load_secrets_file(SECRETS_DOFILE)["entries"]
    except SecretsSchemaError as error:
        return [], str(error).splitlines()[0]
    holders: dict[str, int] = {}
    usable: set[str] = set()
    for login in entries:
        for secret in login["secrets"]:
            if VAULT_PASSWORD_KEY not in secret["keyValues"]:
                continue
            holders[login["name"]] = holders.get(login["name"], 0) + 1
            value = secret["keyValues"][VAULT_PASSWORD_KEY]
            if isinstance(value, str) and value != "":
                usable.add(login["name"])
    return sorted((name for name in usable if holders[name] == 1), key=str.casefold), ""


def read_copy_locks() -> CopyLocks:
    locker = read_locker_state()
    names, vault_problem = _vault_password_names()
    return {"gpg": locker["gpg"], "own_key": locker["own"] != "", "typed_password": hasattr(os, "mkfifo"), "vault_passwords": names, "vault_problem": vault_problem}
