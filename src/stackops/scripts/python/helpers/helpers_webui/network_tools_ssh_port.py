import getpass
import glob
import os
import platform
import re
import socket
from pathlib import Path

from stackops.scripts.python.helpers.helpers_network.ssh.ssh_debug_common import assess_sshd_configuration
from stackops.scripts.python.helpers.helpers_network.ssh.ssh_debug_linux_utils import find_linux_sshd
from stackops.scripts.python.helpers.helpers_webui.network_tools_constants import (
    LINUX_FIREWALL_TOOLS,
    PORT_PROBE_SECONDS,
    SELINUX_SWITCH,
    SSH_STANDARD_PORT,
    SSHD_INCLUDE_DEPTH,
)
from stackops.scripts.python.helpers.helpers_webui.network_tools_model import PortProbe, SshPort, ToolsProblem
from stackops.scripts.python.helpers.helpers_webui.network_tools_wsl import read_side
from stackops.utils.ssh_utils.ssh_port_change import SSHD_CONFIG_PATH
from stackops.utils.ssh_utils.ssh_port_commands import resolve_trusted_system_command

PORT_LINE = re.compile(r"^[ \t]*Port\s+(\d+)[ \t]*(?:#.*)?$", flags=re.IGNORECASE)
INCLUDE_LINE = re.compile(r"^[ \t]*Include\s+(.+?)[ \t]*$", flags=re.IGNORECASE)
MATCH_LINE = re.compile(r"^[ \t]*Match(?:[ \t]|$)", flags=re.IGNORECASE)


# The ports a settings file names before its first Match block, with the files it includes read where their Include line stands, as the
# server reads them. A file that cannot be read is noted in `unread` and passed over.
def _named_ports(path: Path, depth: int, unread: list[str]) -> list[int]:
    try:
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        unread.append(str(path))
        return []
    ports: list[int] = []
    for line in lines:
        if MATCH_LINE.match(line) is not None:
            break
        included = INCLUDE_LINE.match(line)
        if included is not None and depth > 0:
            for pattern in included.group(1).split():
                for found in sorted(glob.glob(pattern if os.path.isabs(pattern) else str(path.parent / pattern))):
                    ports.extend(_named_ports(path=Path(found), depth=depth - 1, unread=unread))
            continue
        named = PORT_LINE.match(line)
        if named is not None:
            ports.append(int(named.group(1)))
    return ports


# The port the SSH server listens on. The server tells it exactly, but only to an administrator, so without those rights the settings file
# is read the way the server reads it. Reading never changes anything. On a system the command cannot work on, nothing is read at all.
def read_ssh_port() -> SshPort:
    side = read_side()
    answer: SshPort = {
        "system": "macOS" if side == "macos" else platform.system(), "supported": side in ("linux", "wsl"), "wsl": side == "wsl", "installed": False, "ports": [],
        "source": "", "file": str(SSHD_CONFIG_PATH), "unread": [], "problem": "", "root": False, "firewalls": [], "selinux": False,
    }
    if not answer["supported"]:
        return answer
    sshd_path = find_linux_sshd()
    answer = {
        **answer,
        "installed": sshd_path is not None,
        "root": os.geteuid() == 0,
        "firewalls": [name for name in LINUX_FIREWALL_TOOLS if resolve_trusted_system_command(command_name=name) is not None],
        "selinux": Path(SELINUX_SWITCH).exists(),
    }
    if sshd_path is None:
        return answer
    told = assess_sshd_configuration(sshd_path=sshd_path, config_path=None, user_name=getpass.getuser(), connection_context=None, probe_failure_commands=())
    if told.ports is not None:
        return {**answer, "ports": list(told.ports), "source": "server"}
    if not SSHD_CONFIG_PATH.is_file():
        return {**answer, "problem": "missing"}
    unread: list[str] = []
    named = list(dict.fromkeys(_named_ports(path=SSHD_CONFIG_PATH, depth=SSHD_INCLUDE_DEPTH, unread=unread)))
    if str(SSHD_CONFIG_PATH) in unread:
        return {**answer, "problem": "unreadable"}
    return {**answer, "ports": named or [SSH_STANDARD_PORT], "source": "file" if named else "standard", "unread": unread}


# Whether something on this machine answers on a port, asked on both loopback addresses. Nothing is sent to whatever answers.
def probe_local_port(text: str) -> PortProbe | ToolsProblem:
    if not text.isdecimal() or not 1 <= int(text) <= 65_535:
        return ToolsProblem(status=400, message="A port is a whole number from 1 to 65535.")
    port = int(text)
    for family, host in ((socket.AF_INET, "127.0.0.1"), (socket.AF_INET6, "::1")):
        try:
            with socket.socket(family, socket.SOCK_STREAM) as probe:
                probe.settimeout(PORT_PROBE_SECONDS)
                if probe.connect_ex((host, port)) == 0:
                    return {"port": port, "listening": True}
        except OSError:
            # A machine without IPv6 has no second loopback address to ask.
            continue
    return {"port": port, "listening": False}
