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
    peek_reason = "" if peek_ready else ("Wayland blocks direct screen capture; enable Remote Desktop or wayvnc." if wayland else "No screen capture tool (ffmpeg, import, or scrot) found for X11." if displays else "No display is running on this machine.")
    setup: DesktopSetupAction | None = None
    if has_desktop and not vnc_ready:
        if environment == "headed-wayland":
            setup = {
                "kind": "instructions",
                "title": "Enable Wayland remote desktop on demand",
                "summary": "Wayland isolates the screen until desktop sharing is enabled.",
                "button_label": "",
                "command": "wayvnc 127.0.0.1 5900",
                "steps": [
                    "On GNOME: open Settings -> System -> Remote Desktop -> Desktop Sharing (or install and run wayvnc on wlroots compositors).",
                    "Once a local VNC server listens on 127.0.0.1:5900, reload this page to connect with full control.",
                ],
            }
        elif shutil.which("x11vnc") is not None:
            setup = {
                "kind": "start_x11vnc",
                "title": "Start loopback VNC for full control",
                "summary": f"""x11vnc is already installed and can share {displays[0]} on 127.0.0.1:5900 for this WebUI.""",
                "button_label": "Start x11vnc",
                "command": f"""x11vnc -display {displays[0]} -localhost -rfbport 5900 -shared -forever""",
                "steps": ["Starts x11vnc bound strictly to 127.0.0.1 so only this WebUI can reach it."],
            }
        else:
            setup = {
                "kind": "install_x11vnc",
                "title": "Install x11vnc on demand for full control",
                "summary": "Nothing is pre-installed by StackOps. Install x11vnc when you want interactive desktop control on this X11 machine.",
                "button_label": "Copy install command",
                "command": "sudo apt-get update && sudo apt-get install -y x11vnc",
                "steps": [
                    "Run the install command in this machine's Terminal.",
                    "Return here and click Start x11vnc to connect with full control.",
                ],
            }

    if vnc_ready:
        kind_label = "Virtual desktop" if environment == "virtual" else "Desktop"
        summary = f"""{kind_label} ready over local VNC ({", ".join(target["display"] for target in vnc_targets)})."""
    elif has_desktop:
        summary = f"""Found {environment.replace("-", " ")} display, waiting for a local VNC server for full control."""
    else:
        summary = "Headless Linux machine with no active desktop or virtual display."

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
            "title": "Turn on macOS Screen Sharing for full control",
            "summary": "macOS includes a built-in VNC server. Enable it once in System Settings so StackOps can connect over 127.0.0.1:5900.",
            "button_label": "Open Sharing settings",
            "command": "",
            "steps": [
                "Open System Settings -> General -> Sharing and switch on Screen Sharing.",
                "Click the (i) button next to Screen Sharing -> Computer Settings, check 'VNC viewers may control screen with password', and set a password.",
                "Return here and click Refresh to connect with full control.",
            ],
        }
    summary = "macOS Screen Sharing is listening on 127.0.0.1:5900." if vnc_ready else "macOS desktop detected. Enable built-in Screen Sharing for full control, or use Peek now."
    return {
        "platform": "macOS",
        "environment": "headed-macos",
        "headed": True,
        "has_desktop": True,
        "vnc_ready": vnc_ready,
        "vnc_targets": vnc_targets,
        "peek_ready": peek_ready,
        "peek_reason": "" if peek_ready else "screencapture is not available.",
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
    peek_reason = "Remote WebUI over Windows SSH runs in Session 0, which Windows isolates from the desktop. A local VNC service bridges Session 0 cleanly." if in_session_zero else ""
    setup: DesktopSetupAction | None = None
    if not vnc_ready:
        if vnc_installed:
            setup = {
                "kind": "instructions",
                "title": "Start the local VNC service",
                "summary": "A VNC server is installed on this Windows machine, but nothing is listening on 127.0.0.1:5900 yet.",
                "button_label": "Copy start command",
                "command": "Start-Service tvnserver",
                "steps": [
                    "Start the TightVNC / TigerVNC service (bound to loopback only) from an elevated terminal.",
                    "Return here and click Refresh to connect with full control.",
                ],
            }
        else:
            setup = {
                "kind": "install_windows_vnc",
                "title": "Install TightVNC on demand for full control",
                "summary": "StackOps keeps Windows clean by default. Installing TightVNC Server on 127.0.0.1:5900 gives full control even over SSH Session 0 and at the lock screen.",
                "button_label": "Copy install command",
                "command": "winget install -e --id GlavSoft.TightVNC",
                "steps": [
                    "Run the winget command in this machine's Terminal (install as a Windows service).",
                    "In TightVNC Service Configuration, enable 'Allow loopback connections' and bind to 127.0.0.1:5900.",
                    "Return here and click Refresh to connect with full control.",
                ],
            }
    summary = "Windows VNC service is ready on loopback." if vnc_ready else ("Windows desktop (connected via SSH Session 0). Install/start a loopback VNC service for full control." if in_session_zero else "Windows desktop detected. Use Peek now or set up loopback VNC for full control.")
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
