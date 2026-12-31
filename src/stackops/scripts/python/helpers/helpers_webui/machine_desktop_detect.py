import os
import platform
import shutil
import sys
from pathlib import Path

import psutil

from stackops.scripts.python.helpers.helpers_webui.machine_desktop_constants import WINDOWS_VNC_CANDIDATES
from stackops.scripts.python.helpers.helpers_webui.machine_desktop_models import (
    DesktopEnvironment,
    DesktopSetupAction,
    DesktopStatus,
    VncTarget,
)
from stackops.scripts.python.helpers.helpers_webui.machine_desktop_ports import discover_vnc_targets
from stackops.scripts.python.helpers.helpers_webui.novnc_assets import describe_novnc_source


def discover_linux_x11_displays() -> list[str]:
    found: list[str] = []
    unix_dir = Path("/tmp/.X11-unix")
    if unix_dir.is_dir():
        numbers: list[int] = []
        for entry in unix_dir.iterdir():
            if entry.name.startswith("X") and entry.name[1:].isdigit():
                numbers.append(int(entry.name[1:]))
        found.extend(f""":{number}""" for number in sorted(numbers))
    env_display = os.environ.get("DISPLAY", "").strip()
    if env_display != "" and env_display not in found:
        found.insert(0, env_display)
    return found


def _has_linux_wayland_socket() -> bool:
    if os.environ.get("WAYLAND_DISPLAY", "") != "" or os.environ.get("XDG_SESSION_TYPE", "").casefold() == "wayland":
        return True
    runtime_dir = os.environ.get("XDG_RUNTIME_DIR", "")
    if runtime_dir == "" and hasattr(os, "getuid"):
        runtime_dir = f"""/run/user/{os.getuid()}"""
    if runtime_dir == "":
        return False
    runtime_path = Path(runtime_dir)
    if not runtime_path.is_dir():
        return False
    return any(entry.name.startswith("wayland-") and not entry.name.endswith(".lock") for entry in runtime_path.iterdir())


def _has_linux_virtual_x_server() -> bool:
    for process in psutil.process_iter(["name"]):
        try:
            name = (process.info.get("name") or "").lower()
        except (psutil.Error, OSError):
            continue
        if name in ("xvnc", "xtigervnc", "xvfb", "xorg-virtual"):
            return True
    return False


def _has_linux_connected_monitor() -> bool:
    drm = Path("/sys/class/drm")
    if not drm.is_dir():
        return False
    for status_file in drm.glob("card*-*/status"):
        try:
            if status_file.read_text(encoding="utf-8").strip().lower() == "connected":
                return True
        except OSError:
            continue
    return False


def _linux_x11_peek_tool() -> str | None:
    for candidate in ("ffmpeg", "import", "scrot"):
        if shutil.which(candidate) is not None:
            return candidate
    return None


def _windows_session_id() -> int | None:
    if sys.platform != "win32":
        return None
    try:
        import ctypes

        session_id = ctypes.c_uint32(0)
        pid = ctypes.windll.kernel32.GetCurrentProcessId()
        if ctypes.windll.kernel32.ProcessIdToSessionId(pid, ctypes.byref(session_id)):
            return int(session_id.value)
    except (AttributeError, OSError):
        return None
    return None


def _detect_linux(vnc_targets: list[VncTarget]) -> DesktopStatus:
    displays = discover_linux_x11_displays()
    wayland = _has_linux_wayland_socket()
    virtual_x = _has_linux_virtual_x_server()
    monitor = _has_linux_connected_monitor()
    environment: DesktopEnvironment
    headed: bool
    if wayland:
        environment = "headed-wayland"
        headed = True
    elif displays and (monitor or not virtual_x):
        environment = "headed-x11"
        headed = True
    elif displays or vnc_targets:
        environment = "virtual"
        headed = False
    else:
        environment = "headless"
        headed = False

    has_desktop = headed or environment == "virtual" or len(vnc_targets) > 0
    vnc_ready = len(vnc_targets) > 0
    peek_tool = _linux_x11_peek_tool() if displays else None
    peek_ready = len(displays) > 0 and peek_tool is not None
    peek_reason = "" if peek_ready else ("Wayland does not let another program capture the screen, so it cannot be watched without desktop sharing." if wayland else "Watching the screen takes ffmpeg, ImageMagick or scrot, and none of them is installed." if displays else "No display is running on this machine.")
    setup: DesktopSetupAction | None = None
    if has_desktop and not vnc_ready:
        if environment == "headed-wayland":
            setup = {
                "kind": "instructions",
                "title": "Turn on desktop sharing",
                "summary": "Wayland keeps the screen to itself until desktop sharing is switched on.",
                "button_label": "",
                "command": "wayvnc 127.0.0.1 5900",
                "steps": [
                    "On GNOME, open Settings › System › Remote Desktop and switch on Desktop Sharing. On another desktop, install wayvnc and run the command above.",
                    "Come back and refresh this page.",
                ],
            }
        elif shutil.which("x11vnc") is not None:
            setup = {
                "kind": "start_x11vnc",
                "title": "Start desktop sharing",
                "summary": f"""x11vnc is installed and can share display {displays[0]} with this page. It answers only on this machine, never over the network.""",
                "button_label": "Start desktop sharing",
                "command": f"""x11vnc -display {displays[0]} -localhost -rfbport 5900 -shared -forever""",
                "steps": [],
            }
        else:
            setup = {
                "kind": "install_x11vnc",
                "title": "Install x11vnc to control this desktop",
                "summary": "Controlling the desktop from the browser takes x11vnc, which is not installed.",
                "button_label": "Copy command",
                "command": "sudo apt-get update && sudo apt-get install -y x11vnc",
                "steps": [
                    "Run the command in a terminal on this machine.",
                    "Come back and refresh this page.",
                ],
            }

    if vnc_ready:
        kind_label = "A virtual desktop" if environment == "virtual" else "This desktop"
        summary = f"""{kind_label} is shared and ready ({", ".join(target["display"] for target in vnc_targets)})."""
    elif has_desktop:
        summary = "A desktop is running here, and it is not shared yet."
    else:
        summary = "Nothing is shown on a screen here, real or virtual."

    return {
        "platform": "Linux",
        "environment": environment,
        "headed": headed,
        "has_desktop": has_desktop,
        "vnc_ready": vnc_ready,
        "vnc_targets": vnc_targets,
        "peek_ready": peek_ready,
        "peek_reason": peek_reason,
        "novnc_source": describe_novnc_source(),
        "setup": setup,
        "summary": summary,
    }


def _detect_macos(vnc_targets: list[VncTarget]) -> DesktopStatus:
    vnc_ready = len(vnc_targets) > 0
    peek_ready = Path("/usr/sbin/screencapture").is_file()
    setup: DesktopSetupAction | None = None
    if not vnc_ready:
        setup = {
            "kind": "open_macos_sharing",
            "title": "Turn on Screen Sharing to control this Mac",
            "summary": "macOS has screen sharing built in. Switch it on once and this page can control the desktop.",
            "button_label": "Open Sharing settings",
            "command": "",
            "steps": [
                "In System Settings › General › Sharing, switch on Screen Sharing.",
                "Press the (i) next to Screen Sharing, open Computer Settings, tick “VNC viewers may control screen with password” and set a password.",
                "Come back and refresh this page.",
            ],
        }
    summary = "Screen Sharing is on." if vnc_ready else "Screen Sharing is off, so this desktop can be watched but not controlled."
    return {
        "platform": "macOS",
        "environment": "headed-macos",
        "headed": True,
        "has_desktop": True,
        "vnc_ready": vnc_ready,
        "vnc_targets": vnc_targets,
        "peek_ready": peek_ready,
        "peek_reason": "" if peek_ready else "The screen cannot be watched: the screencapture program is missing.",
        "novnc_source": describe_novnc_source(),
        "setup": setup,
        "summary": summary,
    }


def _detect_windows(vnc_targets: list[VncTarget]) -> DesktopStatus:
    vnc_ready = len(vnc_targets) > 0
    session_id = _windows_session_id()
    in_session_zero = session_id == 0
    vnc_installed = any(Path(candidate).is_file() for candidate in WINDOWS_VNC_CANDIDATES)
    peek_ready = not in_session_zero and (shutil.which("powershell.exe") is not None or shutil.which("pwsh.exe") is not None)
    peek_reason = "This page reaches Windows over SSH, which Windows keeps apart from the desktop, so the screen cannot be watched without a VNC service." if in_session_zero else ""
    setup: DesktopSetupAction | None = None
    if not vnc_ready:
        if vnc_installed:
            setup = {
                "kind": "instructions",
                "title": "Start the VNC service",
                "summary": "A VNC server is installed on this machine, and it is not running.",
                "button_label": "Copy command",
                "command": "Start-Service tvnserver",
                "steps": [
                    "Run the command in a terminal opened as administrator.",
                    "Come back and refresh this page.",
                ],
            }
        else:
            setup = {
                "kind": "install_windows_vnc",
                "title": "Install TightVNC to control this desktop",
                "summary": "Controlling the desktop from the browser takes a VNC server, and none is installed. TightVNC also works at the lock screen and when this page is reached over SSH.",
                "button_label": "Copy command",
                "command": "winget install -e --id GlavSoft.TightVNC",
                "steps": [
                    "Run the command in a terminal on this machine, and install TightVNC as a Windows service.",
                    "In TightVNC's service settings, allow loopback connections and have it answer on 127.0.0.1, port 5900.",
                    "Come back and refresh this page.",
                ],
            }
    summary = "The VNC service is running." if vnc_ready else ("This page reaches Windows over SSH, which is kept apart from the desktop. A VNC service gets past that." if in_session_zero else "No VNC service is running, so this desktop can be watched but not controlled.")
    return {
        "platform": "Windows",
        "environment": "headed-windows",
        "headed": True,
        "has_desktop": True,
        "vnc_ready": vnc_ready,
        "vnc_targets": vnc_targets,
        "peek_ready": peek_ready,
        "peek_reason": peek_reason,
        "novnc_source": describe_novnc_source(),
        "setup": setup,
        "summary": summary,
    }


def detect_desktop_status() -> DesktopStatus:
    vnc_targets = discover_vnc_targets()
    system = platform.system()
    if system == "Darwin":
        return _detect_macos(vnc_targets=vnc_targets)
    if system == "Windows":
        return _detect_windows(vnc_targets=vnc_targets)
    return _detect_linux(vnc_targets=vnc_targets)
