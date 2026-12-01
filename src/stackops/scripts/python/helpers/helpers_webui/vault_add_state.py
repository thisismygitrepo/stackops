import hashlib
import subprocess
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.vault_add_constants import VAULT_ADD_GIT_SECONDS, VaultAddGit
from stackops.scripts.python.helpers.helpers_webui.vault_file_problem import explain_vault_problem
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_views import vault_sources
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file


# A vault file a secret can be added to. `version` is the hash of the file as it was read, and empty for one that is not there or could not
# be opened. `problem` says in plain words why a file cannot take a secret, and is empty for one that can. Each login is the file's own entry
# with its place in the file as `index`, and each secret's `keyValues` replaced by `values`: the names of its values, and never a value.
class VaultAddPlace(TypedDict):
    name: str
    path: str
    exists: bool
    version: str
    problem: str
    git: VaultAddGit
    logins: list[dict[str, object]]


# What Add a secret shows on arrival: every vault file of the folder the page works in, the way the Vault page names them, with the logins
# each holds. Each file is read by itself, so one that is broken or locked leaves the others usable.
def read_add_state(base_directory: str) -> dict[str, list[VaultAddPlace]] | VaultProblem:
    try:
        sources = vault_sources(base_directory)
    except ValueError as error:
        return VaultProblem(status=400, message=str(error))
    return {"sources": [_place(name=name, path=path) for name, path in sources]}


def _place(name: str, path: Path) -> VaultAddPlace:
    git = _git_state(name=name, path=path)
    if not path.is_file():
        return {"name": name, "path": str(path), "exists": False, "version": "", "problem": "", "git": git, "logins": []}
    try:
        version = hashlib.sha256(path.read_bytes()).hexdigest()
        entries = load_secrets_file(path)["entries"]
    except SecretsSchemaError as error:
        return {"name": name, "path": str(path), "exists": True, "version": "", "problem": explain_vault_problem(message=str(error), path=path)["what"], "git": git, "logins": []}
    except UnicodeError:
        return {"name": name, "path": str(path), "exists": True, "version": "", "problem": "The file does not hold text a vault file can be read from.", "git": git, "logins": []}
    except OSError as error:
        return {"name": name, "path": str(path), "exists": True, "version": "", "problem": f"""This machine does not let the file be opened: {error.strerror}.""", "git": git, "logins": []}
    logins: list[dict[str, object]] = [
        {
            **login,
            "index": index,
            "secrets": [
                {
                    **{field: content for field, content in secret.items() if field != "keyValues"},
                    "values": [{"key": key, "json": not isinstance(value, str)} for key, value in secret["keyValues"].items()],
                }
                for secret in login["secrets"]
            ],
        }
        for index, login in enumerate(entries)
    ]
    return {"name": name, "path": str(path), "exists": True, "version": version, "problem": "", "git": git, "logins": logins}


# Only a project's file is asked about: it lies inside the project, three folders down from its root, where a commit can pick it up.
def _git_state(name: str, path: Path) -> VaultAddGit:
    if name.split(":")[0] != "workspace":
        return "none"
    root = path.parents[2]
    try:
        tracked = subprocess.run(["git", "-C", str(root), "ls-files", "--error-unmatch", "--", str(path)], capture_output=True, check=False, timeout=VAULT_ADD_GIT_SECONDS)
        ignored = subprocess.run(["git", "-C", str(root), "check-ignore", "--quiet", "--", str(path)], capture_output=True, check=False, timeout=VAULT_ADD_GIT_SECONDS)
    except (OSError, subprocess.TimeoutExpired):
        return "none"
    if tracked.returncode == 0:
        return "tracked"
    match ignored.returncode:
        case 0:
            return "ignored"
        case 1:
            return "included"
        case _:
            return "none"
