import os
import shutil
import subprocess
from pathlib import Path

from stackops.scripts.python.helpers.helpers_webui.cloud_mount_constants import (
    FUSE_T_PATHS,
    LINUX_INSTALLERS,
    MACFUSE_PATHS,
    PROGRAM_ANSWER_SECONDS,
    SESSION_PROGRAMS,
    WINFSP_FOLDER,
)
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_model import LayerNeed, MountNeeds, ProgramNeed, SessionKeepers
from stackops.utils.default_multiplexer import resolve_session_multiplexer


def _said(command: list[str]) -> str:
    try:
        return subprocess.run(command, capture_output=True, text=True, check=False, timeout=PROGRAM_ANSWER_SECONDS).stdout
    except (OSError, subprocess.TimeoutExpired):
        return ""


# rclone mounts through FUSE on macOS and Windows only when it was built with that part ("cmount" among its build tags). The build Homebrew
# ships leaves it out. On Linux every build can mount.
def _read_rclone(system_name: str) -> ProgramNeed:
    path = shutil.which("rclone")
    if path is None:
        return {"found": False, "path": "", "version": "", "can_mount": False}
    lines = _said([path, "version"]).splitlines()
    version = lines[0].removeprefix("rclone").strip().removeprefix("v") if lines else ""
    tags = next((line.partition(":")[2] for line in lines if "go/tags" in line), "")
    return {"found": True, "path": path, "version": version, "can_mount": system_name == "Linux" or "cmount" in tags}


# macFUSE loads its part of the system at the first mount after a start. One that is not loaded has either not been used since then, or is
# waiting for the person to allow it in System Settings; nothing tells the two apart from here.
def macfuse_loaded() -> bool:
    return "macfuse" in _said(["kmutil", "showloaded", "--list-only"]).lower()


def _read_layer(system_name: str) -> LayerNeed:
    missing: LayerNeed = {"found": False, "name": "", "loaded": None, "installer": ""}
    match system_name:
        case "Darwin":
            if any(Path(path).exists() for path in MACFUSE_PATHS):
                return {"found": True, "name": "macFUSE", "loaded": macfuse_loaded(), "installer": ""}
            if any(Path(path).exists() for path in FUSE_T_PATHS):
                return {"found": True, "name": "FUSE-T", "loaded": None, "installer": ""}
            return missing
        case "Linux":
            if Path("/dev/fuse").exists() and (shutil.which("fusermount3") is not None or shutil.which("fusermount") is not None):
                return {"found": True, "name": "FUSE", "loaded": None, "installer": ""}
            return {**missing, "installer": next((name for name in LINUX_INSTALLERS if shutil.which(name) is not None), "")}
        case "Windows":
            if (Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / WINFSP_FOLDER).exists():
                return {"found": True, "name": "WinFsp", "loaded": None, "installer": ""}
            return missing
        case _:
            return missing


# The command keeps a mount in tmux or tuios on macOS and Linux, and in mprocs on Windows. Only the ones installed here are offered.
def _read_sessions(system_name: str) -> SessionKeepers:
    offered = ("mprocs",) if system_name == "Windows" else tuple(name for name in SESSION_PROGRAMS if name != "mprocs")
    try:
        usual: str = resolve_session_multiplexer(multiplexer=None)
    except (OSError, ValueError):
        usual = ""
    return {"found": [name for name in offered if shutil.which(name) is not None], "usual": usual}


# What a mount needs on this machine, checked and not assumed: rclone, a build of it that can mount, and the layer that lets a program add
# a folder to the system. A terminal program is only needed to keep a mount in a terminal session.
def read_mount_needs(system_name: str) -> MountNeeds:
    return {
        "rclone": _read_rclone(system_name=system_name),
        "layer": _read_layer(system_name=system_name),
        "sessions": _read_sessions(system_name=system_name),
        "can_open": system_name in ("Darwin", "Windows") or shutil.which("xdg-open") is not None,
    }
