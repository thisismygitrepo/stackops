import os
import platform
import re
import subprocess
from pathlib import Path

from stackops.scripts.python.helpers.helpers_webui.network_system import read_tool
from stackops.scripts.python.helpers.helpers_webui.network_tools_constants import (
    LINK_NAME_IN_WSL,
    LINK_NAME_ON_WINDOWS,
    TOOLS_READ_SECONDS,
    WINDOWS_SHARED_FOLDERS,
    WINDOWS_USERS_FOLDER,
    WSL_ROUTE_PROBE,
)
from stackops.scripts.python.helpers.helpers_webui.network_tools_model import HomeLink, LinkStanding, Side, WslOverview
from stackops.utils.ssh_utils.wsl_helper import ensure_wsl_environment, resolve_windows_home_from_wsl, resolve_wsl_home_on_windows


# Which side of a Windows machine with WSL this is, told by the signs the WSL commands themselves look for.
def read_side() -> Side:
    system = platform.system()
    if system == "Windows":
        return "windows"
    if system == "Darwin":
        return "macos"
    if system != "Linux":
        return "other"
    try:
        ensure_wsl_environment()
    except RuntimeError:
        return "linux"
    return "wsl"


# How the link between the two home folders stands, judged the way the link command judges it (`wsl_helper.ensure_symlink`): a link that
# leads to the right folder is left alone, one that leads elsewhere is replaced, and a file or folder in its place stops the command.
def _read_link(side: Side, windows_username: str | None) -> HomeLink:
    link_path = Path.home() / (LINK_NAME_IN_WSL if side == "wsl" else LINK_NAME_ON_WINDOWS)
    target = ""
    problem = ""
    try:
        target = str(resolve_windows_home_from_wsl(windows_username) if side == "wsl" else resolve_wsl_home_on_windows())
    except (RuntimeError, OSError, subprocess.SubprocessError) as error:
        problem = str(error)
    points_at = os.path.realpath(link_path) if link_path.is_symlink() else ""
    standing: LinkStanding
    if link_path.is_symlink():
        standing = "linked" if target != "" and os.path.normcase(points_at) == os.path.normcase(os.path.realpath(target)) else "elsewhere"
    else:
        standing = "blocked" if link_path.exists() else "missing"
    return {"path": str(link_path), "target": target, "standing": standing, "points_at": points_at, "problem": problem}


# What the Windows and WSL page shows on arrival: the side this is and how the home link stands. All of it is read from files and from
# this machine's own routes; what Windows has to be asked for comes apart (`network_tools_wsl_windows.py`). `windows_username` is the
# person's pick of a Windows account for the link, or None for the one the command would find by itself.
def read_wsl_overview(windows_username: str | None) -> WslOverview:
    side = read_side()
    overview: WslOverview = {"side": side, "distribution": "", "address": "", "link": None, "users": [], "default_user": ""}
    if side == "windows":
        return {**overview, "link": _read_link(side=side, windows_username=None)}
    if side != "wsl":
        return overview
    route = read_tool(list(WSL_ROUTE_PROBE), TOOLS_READ_SECONDS)
    source = re.search(r"\bsrc (\d+(?:\.\d+){3})", route or "")
    try:
        users = sorted(entry.name for entry in Path(WINDOWS_USERS_FOLDER).iterdir() if entry.is_dir() and entry.name.lower() not in WINDOWS_SHARED_FOLDERS)
    except OSError:
        users = []
    found = _read_link(side=side, windows_username=None)
    return {
        **overview,
        "distribution": os.environ.get("WSL_DISTRO_NAME", ""),
        "address": "" if source is None else source.group(1),
        "link": found if windows_username is None else _read_link(side=side, windows_username=windows_username),
        "users": users,
        "default_user": Path(found["target"]).name if found["target"] != "" else "",
    }
