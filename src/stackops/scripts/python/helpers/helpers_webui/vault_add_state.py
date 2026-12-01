import subprocess
from pathlib import Path

from stackops.scripts.python.helpers.helpers_webui.vault_add_constants import VAULT_ADD_GIT_SECONDS, VaultAddGit
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_views import VaultSourceView, read_vault


# A vault file a secret can be added to, as the Vault page lists it (names and labels, never a value), with how Git stands to it.
class VaultAddPlace(VaultSourceView):
    git: VaultAddGit


# What Add a secret shows on arrival: every vault file of the folder the page works in, with the logins it holds. Nothing here reads a value
# out of the server: the files are read with values hidden.
def read_add_state(base_directory: str) -> dict[str, list[VaultAddPlace]] | VaultProblem:
    vault = read_vault(base_directory=base_directory, reveal="hidden")
    match vault:
        case VaultProblem():
            return vault
        case _:
            return {"sources": [{**source, "git": _git_state(name=source["name"], path=Path(source["path"]))} for source in vault["sources"]]}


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
