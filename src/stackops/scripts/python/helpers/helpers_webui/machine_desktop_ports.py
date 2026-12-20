import platform
import shutil
import subprocess
from pathlib import Path

import psutil

from stackops.scripts.python.helpers.helpers_webui.machine_desktop_constants import VNC_PORT_MAX, VNC_PORT_MIN
from stackops.scripts.python.helpers.helpers_webui.machine_desktop_models import VncTarget

_LOOPBACK_BIND_IPS = frozenset({"127.0.0.1", "::1", "0.0.0.0", "::", "", "*"})
_VIRTUAL_VNC_PROCESSES = frozenset({"xvnc", "xtigervnc", "xvnc4"})
_APPLE_VNC_PROCESSES = frozenset({"screensharingd", "ardagent", "launchd"})


def _process_name(pid: int | None) -> str:
    if pid is None:
        return ""
    try:
        return psutil.Process(pid).name()
    except (psutil.Error, OSError):
        return ""


def _parse_proc_net_tcp(path: Path) -> set[int]:
    ports: set[int] = set()
    if not path.is_file():
        return ports
    try:
        lines = path.read_text(encoding="utf-8").splitlines()[1:]
    except OSError:
        return ports
    for line in lines:
        parts = line.split()
        if len(parts) < 4 or parts[3] != "0A":
            continue
        local_ip_hex, _, port_hex = parts[1].partition(":")
        if port_hex == "":
            continue
        port = int(port_hex, 16)
        if not (VNC_PORT_MIN <= port <= VNC_PORT_MAX):
            continue
        if local_ip_hex in ("0100007F", "00000000", "00000000000000000000000001000000", "00000000000000000000000000000000"):
            ports.add(port)
    return ports


def _parse_macos_netstat_vnc_ports() -> set[int]:
    ports: set[int] = set()
    netstat = shutil.which("netstat")
    if netstat is None:
        return ports
    try:
        done = subprocess.run([netstat, "-an", "-p", "tcp"], capture_output=True, text=True, timeout=3.0, check=False)
    except (subprocess.SubprocessError, OSError):
        return ports
    for line in done.stdout.splitlines():
        if "LISTEN" not in line:
            continue
        parts = line.split()
        if len(parts) < 4:
            continue
        local = parts[3]
        host, sep, port_text = local.rpartition(".")
        if sep == "" or not port_text.isdigit():
            continue
        port = int(port_text)
        if VNC_PORT_MIN <= port <= VNC_PORT_MAX and host in ("127.0.0.1", "::1", "*", "0.0.0.0"):
            ports.add(port)
    return ports


def passive_listening_vnc_ports() -> dict[int, str]:
    found: dict[int, str] = {}
    try:
        for conn in psutil.net_connections(kind="tcp"):
            if conn.status != psutil.CONN_LISTEN or not conn.laddr:
                continue
            port = int(conn.laddr.port)
            ip = str(conn.laddr.ip)
            if VNC_PORT_MIN <= port <= VNC_PORT_MAX and ip in _LOOPBACK_BIND_IPS:
                name = _process_name(pid=conn.pid)
                if port not in found or found[port] == "":
                    found[port] = name
    except (psutil.AccessDenied, psutil.Error, OSError):
        pass

    if platform.system() == "Linux":
        for proc_file in (Path("/proc/net/tcp"), Path("/proc/net/tcp6")):
            for port in _parse_proc_net_tcp(path=proc_file):
                found.setdefault(port, "")
    elif platform.system() == "Darwin":
        for port in _parse_macos_netstat_vnc_ports():
            found.setdefault(port, "")
    return found


def is_vnc_port_listening(port: int) -> bool:
    return port in passive_listening_vnc_ports()


def discover_vnc_targets() -> list[VncTarget]:
    listening = passive_listening_vnc_ports()
    is_macos = platform.system() == "Darwin"
    targets: list[VncTarget] = []
    for port in sorted(listening):
        proc = listening[port]
        proc_lower = proc.lower()
        display_num = port - VNC_PORT_MIN
        apple_ard = is_macos and (port == VNC_PORT_MIN or proc_lower in _APPLE_VNC_PROCESSES)
        if apple_ard:
            label = f"""Screen Sharing (:{display_num})"""
        elif proc_lower in _VIRTUAL_VNC_PROCESSES:
            label = f"""Virtual desktop (:{display_num})"""
        else:
            label = f"""Desktop :{display_num} (port {port})"""
        targets.append(
            {
                "port": port,
                "display": f""":{display_num}""",
                "label": label,
                "rfb_version": proc if proc != "" else "RFB",
                "apple_ard": apple_ard,
            }
        )
    return targets
