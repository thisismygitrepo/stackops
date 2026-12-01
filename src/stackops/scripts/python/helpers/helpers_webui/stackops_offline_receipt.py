import zipfile
from pathlib import Path
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.stackops_guide_constants import INSTALL_SCRIPT_NAMES, INSTALLERS_SHOWN, SIZE_WALK_SECONDS
from stackops.scripts.python.helpers.helpers_webui.stackops_offline_sizes import measure_folder


class InstallerView(TypedDict):
    name: str
    path: str
    kind: Literal["archive", "folder"]
    target: str
    written_at: float
    bytes: int
    unpacked_bytes: int
    files: int
    capped: bool
    readable: bool
    script: str
    programs: list[str]
    missing: list[str]
    settings_files: int
    runtime: bool


class InstallersView(TypedDict):
    folder: str
    kind: Literal["folder", "missing", "other"]
    installers: list[InstallerView]


def _missing_programs(programs: list[str]) -> list[str]:
    from stackops.utils.installer_utils import installer_offline_constants as constants

    present = {name.removesuffix(".exe") for name in programs}
    return [name for name in constants.BINARY_NAMES if name not in present]


# What an installer holds, read from the archive's own list of files without unpacking it. An archive that is still being written, or is
# damaged, has no such list yet and comes back as not readable.
def _read_archive(view: InstallerView, path: Path) -> InstallerView:
    try:
        with zipfile.ZipFile(path) as archive:
            entries = [entry for entry in archive.infolist() if not entry.is_dir()]
    except (OSError, zipfile.BadZipFile):
        return {**view, "readable": False}
    names = {entry.filename for entry in entries}
    programs = sorted(name.partition("/")[2] for name in names if name.startswith("binaries/") and name.count("/") == 1)
    return {
        **view,
        "unpacked_bytes": sum(entry.file_size for entry in entries),
        "files": len(entries),
        "script": next((script for script in INSTALL_SCRIPT_NAMES if script in names), ""),
        "programs": programs,
        "missing": _missing_programs(programs),
        "settings_files": sum(1 for name in names if name.startswith("configs/")),
        "runtime": "uv_bundle/uv_manifest.env" in names,
    }


def _read_unpacked(view: InstallerView, path: Path) -> InstallerView:
    whole = measure_folder(root=path, left_out="", seconds=SIZE_WALK_SECONDS)
    programs_folder = path.joinpath("binaries")
    programs = sorted(entry.name for entry in programs_folder.iterdir() if entry.is_file()) if programs_folder.is_dir() else []
    return {
        **view,
        "bytes": whole["bytes"],
        "unpacked_bytes": whole["bytes"],
        "files": whole["files"],
        "capped": whole["capped"],
        "script": next((script for script in INSTALL_SCRIPT_NAMES if path.joinpath(script).is_file()), ""),
        "programs": programs,
        "missing": _missing_programs(programs),
        "settings_files": measure_folder(root=path.joinpath("configs"), left_out="", seconds=SIZE_WALK_SECONDS)["files"],
        "runtime": path.joinpath("uv_bundle", "uv_manifest.env").is_file(),
    }


# The installers in one folder, newest first: the archives a build writes and the folders a download unpacks, each with what it holds.
# This is what the page shows after a run in place of the command's printed receipt, and it reads the same for an installer made earlier.
def read_installers(folder: Path) -> InstallersView:
    from stackops.jobs.scripts_dynamic import download_stackops_offline_installer as downloader

    prefix = f"""{downloader.DEFAULT_OUTPUT_DIR_NAME}-"""
    if not folder.is_dir():
        return {"folder": str(folder), "kind": "other" if folder.exists() else "missing", "installers": []}
    found: list[InstallerView] = []
    for entry in folder.iterdir():
        is_archive = entry.is_file() and entry.suffix == ".zip"
        if not entry.name.startswith(prefix) or not (is_archive or entry.is_dir()):
            continue
        facts = entry.stat()
        view: InstallerView = {
            "name": entry.name, "path": str(entry), "kind": "archive" if is_archive else "folder", "target": entry.name.removeprefix(prefix).removesuffix(".zip"),
            # A download keeps the dates of the published copy, so the later of the two dates is when it reached this machine.
            "written_at": max(facts.st_mtime, facts.st_ctime), "bytes": facts.st_size, "unpacked_bytes": 0, "files": 0, "capped": False, "readable": True,
            "script": "", "programs": [], "missing": [], "settings_files": 0, "runtime": False,
        }
        found.append(_read_archive(view=view, path=entry) if is_archive else _read_unpacked(view=view, path=entry))
    found.sort(key=lambda installer: installer["written_at"], reverse=True)
    return {"folder": str(folder), "kind": "folder", "installers": found[:INSTALLERS_SHOWN]}
