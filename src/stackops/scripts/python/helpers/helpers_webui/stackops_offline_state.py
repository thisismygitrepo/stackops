import os
import platform
import shutil
from pathlib import Path
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.constants import LAUNCH_PATH_VARIABLE

type RuntimeGap = Literal["", "system", "not_installed", "no_python"]
type UploadGap = Literal["", "no_source", "not_from_source", "no_cloud", "no_rclone"]


class TargetView(TypedDict):
    key: str
    available: bool
    here: bool


class ProgramsView(TypedDict):
    folder: str
    wanted: int
    found: list[str]
    missing: list[str]


class FolderPart(TypedDict):
    folder: str
    found: bool


class RuntimePart(TypedDict):
    folders: list[str]
    gap: RuntimeGap


class UploadView(TypedDict):
    cloud: str
    gap: UploadGap
    remote_root: str
    list_file: str


class UploadPlace(TypedDict):
    archive: str
    inside_home: bool
    remote: str


class TargetsView(TypedDict):
    targets: list[TargetView]
    problem: str


class OfflineState(TypedDict):
    here: str
    system: str
    processor: str
    downloader: bool
    download_root: str
    folder_prefix: str
    build_root: str
    build_name: str
    programs: ProgramsView
    settings: FolderPart
    runtime: RuntimePart
    upload: UploadView


def _here_target() -> str:
    from stackops.utils.installer_utils.installer_offline_publish import _build_target_key  # pyright: ignore[reportPrivateUsage]

    try:
        return _build_target_key(system_name=platform.system(), arch_name=platform.machine())
    except RuntimeError:
        return ""


# The parts of this machine's StackOps a build copies, found the way `installer_offline_uv.export_uv_bundle` finds them.
def read_runtime_folders() -> tuple[list[Path], RuntimeGap]:
    from stackops.utils.installer_utils import installer_offline_constants as constants
    from stackops.utils.installer_utils.installer_offline_uv import _read_uv_python_bin_name, _read_uv_python_home  # pyright: ignore[reportPrivateUsage]

    tool_root = constants.UV_TOOLS_ROOT.joinpath(constants.UV_TOOL_NAME)
    if platform.system() not in {"Linux", "Darwin"}:
        return [], "system"
    if not tool_root.exists():
        return [tool_root], "not_installed"
    python_home = _read_uv_python_home(tool_root=tool_root)
    if python_home is None or _read_uv_python_bin_name(tool_root=tool_root) is None or not python_home.parent.exists():
        return [tool_root], "no_python"
    return [tool_root, python_home.parent], ""


def _read_upload(run_path: str) -> UploadView:
    from stackops.scripts.python.helpers.helpers_devops.cli_self_repo import developer_repo_root
    from stackops.utils.cloud.default_remote import DefaultRcloneRemoteConfigError, read_default_rclone_remote
    from stackops.utils.installer_utils import installer_offline_constants as constants

    try:
        cloud = read_default_rclone_remote()
    except DefaultRcloneRemoteConfigError:
        cloud = ""
    list_file = constants.OFFLINE_INSTALLER_URL_MAP_PATH
    repo_root = developer_repo_root()
    gap: UploadGap = (
        "no_source" if repo_root is None
        else "not_from_source" if not list_file.resolve().is_relative_to(repo_root.resolve())
        else "no_cloud" if cloud == ""
        else "no_rclone" if shutil.which("rclone", path=run_path) is None
        else ""
    )
    return {"cloud": cloud, "gap": gap, "remote_root": constants.OFFLINE_INSTALLER_UPLOAD_REMOTE_ROOT, "list_file": str(list_file)}


# Where in the default cloud the archive built into `folder` would go, worked out by the helper the upload itself uses. The upload keeps
# the archive's place under the home folder, so an archive outside it cannot be uploaded.
def read_upload_place(folder: Path) -> UploadPlace:
    from stackops.jobs.scripts_dynamic import download_stackops_offline_installer as downloader
    from stackops.utils.cloud import rclone_wrapper
    from stackops.utils.installer_utils import installer_offline_constants as constants

    archive = folder.joinpath(f"""{downloader.DEFAULT_OUTPUT_DIR_NAME}-{platform.system().lower()}-{platform.machine().lower()}.zip""")
    try:
        remote = rclone_wrapper.get_remote_path(local_path=archive, root=constants.OFFLINE_INSTALLER_UPLOAD_REMOTE_ROOT, os_specific=False, rel2home=True, strict=True)
    except ValueError:
        return {"archive": str(archive), "inside_home": False, "remote": ""}
    return {"archive": str(archive), "inside_home": True, "remote": remote.as_posix()}


# The systems an installer is published for, from the list `download-installer --list` prints. The list travels with StackOps; a copy
# without it asks the network, which is why the page reads this apart from the rest.
def read_offline_targets() -> TargetsView:
    from stackops.jobs.scripts_dynamic import download_stackops_offline_installer as downloader

    here = _here_target()
    try:
        return {"targets": [{"key": target.pair, "available": target.url is not None, "here": target.pair == here} for target in downloader.load_installer_targets()], "problem": ""}
    except (OSError, RuntimeError, ValueError) as error:
        return {"targets": [], "problem": str(error)}


# What the offline installer view shows on arrival, read the way the two commands read it and without running either: where a download and
# a build are written by default, what a build would copy from this machine, and whether the finished archive could be uploaded. Sizes take
# longer and are read apart (stackops_offline_sizes.py).
def read_offline_state() -> OfflineState:
    from stackops.jobs.scripts_dynamic import download_stackops_offline_installer as downloader
    from stackops.utils.installer_utils import installer_offline_constants as constants

    system_name = platform.system()
    run_path = os.environ.get(LAUNCH_PATH_VARIABLE, os.environ.get("PATH", ""))
    install_path = constants.resolve_install_path(system_name=system_name)
    names = [constants.resolve_binary_source_name(binary_name=name, system_name=system_name) for name in constants.BINARY_NAMES]
    found = [name for name in names if install_path.joinpath(name).exists()]
    runtime_folders, runtime_gap = read_runtime_folders()
    return {
        "here": _here_target(),
        "system": system_name,
        "processor": platform.machine(),
        "downloader": shutil.which("uvx", path=run_path) is not None,
        "download_root": str(downloader.DEFAULT_OUTPUT_ROOT),
        "folder_prefix": downloader.DEFAULT_OUTPUT_DIR_NAME,
        "build_root": str(constants.DEFAULT_OUTPUT_ROOT),
        "build_name": f"""{downloader.DEFAULT_OUTPUT_DIR_NAME}-{system_name.lower()}-{platform.machine().lower()}""",
        "programs": {"folder": str(install_path), "wanted": len(names), "found": found, "missing": [name for name in names if name not in found]},
        "settings": {"folder": str(constants.CONFIG_ROOT), "found": constants.CONFIG_ROOT.exists()},
        "runtime": {"folders": [str(folder) for folder in runtime_folders], "gap": runtime_gap},
        "upload": _read_upload(run_path=run_path),
    }
