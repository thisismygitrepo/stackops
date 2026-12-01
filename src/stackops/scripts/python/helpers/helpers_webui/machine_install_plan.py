import platform
import shutil
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.machine_install_constants import UV_INSTALLER_POSIX, UV_INSTALLER_WINDOWS
from stackops.scripts.python.helpers.helpers_webui.machine_install_folder import FolderView, read_folder
from stackops.scripts.python.helpers.helpers_webui.machine_update_latest import BranchAnswer, IndexAnswer, LookupTrouble, latest_release


# What the two commands would work with on this machine, read with what they themselves use. `usual` is the one folder `devops self install`
# clones into and installs from, which is also where the update looks for a source folder. `minimum` is the oldest release the install
# accepts, as `requirement` words it for uv. `uv_path` is where both commands call uv, whatever the PATH says, and `uv_installer` the
# command that puts it there. `https_remote` and `ssh_remote` are the two built-in addresses of the repository.
class InstallPlan(TypedDict):
    usual: FolderView
    minimum: str
    requirement: str
    python: str
    uv_path: str
    uv_ready: bool
    uv_installer: str
    git_ready: bool
    https_remote: str
    ssh_remote: str


# Whether the release the install asks for is out. `enough` is false when the newest release on the package index is older than `minimum`,
# which a copy run from an unreleased source folder can be: the install would then find nothing to install.
class ReleaseView(TypedDict):
    minimum: str
    trouble: LookupTrouble
    version: str
    released_at: str
    page: str
    enough: bool


def read_install_plan() -> InstallPlan:
    from stackops.scripts.python.helpers.helpers_devops.cli_self_clone import STACKOPS_REPO_HTTPS, STACKOPS_REPO_SSH
    from stackops.utils.code import get_uv_command
    from stackops.utils.constants import STACKOPS_PYTHON_VERSION
    from stackops.utils.source_of_truth import STACKOPS_REPO_DIR
    from stackops.utils.ssh_utils.abc import STACKOPS_REQUIREMENT, STACKOPS_VERSION

    system = platform.system()
    # The commands write uv into their shell scripts as a quoted path under the home folder. This is that path, taken from the same words.
    uv_path = Path(get_uv_command(platform=system).strip().removeprefix("&").strip().strip('"').replace("$HOME", str(Path.home())))
    return {
        "usual": read_folder(path=STACKOPS_REPO_DIR),
        "minimum": STACKOPS_VERSION,
        "requirement": STACKOPS_REQUIREMENT,
        "python": STACKOPS_PYTHON_VERSION,
        "uv_path": str(uv_path),
        "uv_ready": uv_path.is_file(),
        "uv_installer": UV_INSTALLER_WINDOWS if system == "Windows" else UV_INSTALLER_POSIX,
        "git_ready": shutil.which("git") is not None,
        "https_remote": STACKOPS_REPO_HTTPS,
        "ssh_remote": STACKOPS_REPO_SSH,
    }


def read_release(fresh: bool, answers: dict[str, IndexAnswer | BranchAnswer]) -> ReleaseView:
    from stackops.utils.ssh_utils.abc import STACKOPS_VERSION

    latest = latest_release(installed_version=STACKOPS_VERSION, fresh=fresh, answers=answers)
    return {
        "minimum": STACKOPS_VERSION,
        "trouble": latest["trouble"],
        "version": latest["version"],
        "released_at": latest["released_at"],
        "page": latest["page"],
        "enough": latest["standing"] != "ahead",
    }
