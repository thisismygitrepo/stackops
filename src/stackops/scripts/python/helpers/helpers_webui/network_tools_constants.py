from typing import Final

# How long a system tool that is only read from is given to answer.
TOOLS_READ_SECONDS: Final[float] = 5.0
# PowerShell takes a second or two to start, and longer when it is started from inside WSL.
POWERSHELL_READ_SECONDS: Final[float] = 15.0
# How long a port on this machine is given to answer before it counts as silent.
PORT_PROBE_SECONDS: Final[float] = 0.4
# The longest text the page may send to be checked as addresses or ports.
TYPED_TEXT_LIMIT: Final[int] = 4096

SSH_STANDARD_PORT: Final[int] = 22
# How many Include lines deep the SSH server's settings are followed.
SSHD_INCLUDE_DEPTH: Final[int] = 4
# The programs that manage a Linux firewall and that the port command looks for (`ssh_port_firewall.py`).
LINUX_FIREWALL_TOOLS: Final[tuple[str, ...]] = ("ufw", "firewall-cmd")
SELINUX_SWITCH: Final[str] = "/sys/fs/selinux/enforce"

WARP_LIST_ARGUMENTS: Final[tuple[str, ...]] = ("tunnel", "ip", "list")

# The Windows programs the WSL commands call, under the names that work from both sides (`cli_device.py`, `wsl.py`).
NETSH_COMMAND: Final[str] = "netsh.exe"
POWERSHELL_COMMAND: Final[str] = "powershell.exe"
# What the firewall command calls every rule it makes (`wsl.open_wsl_port`).
WSL_RULE_PREFIX: Final[str] = "WSL Ports "
# Where the link command looks for Windows home folders from inside WSL, and the folders there that are nobody's home (`wsl_helper.py`).
WINDOWS_USERS_FOLDER: Final[str] = "/mnt/c/Users"
WINDOWS_SHARED_FOLDERS: Final[frozenset[str]] = frozenset({"public", "all users", "default", "default user"})
# The names the link command gives its links: inside WSL and on Windows (`wsl.link_wsl_and_windows`).
LINK_NAME_IN_WSL: Final[str] = "win"
LINK_NAME_ON_WINDOWS: Final[str] = "wsl"
# The address the port-binding command asks the way to, to learn which address WSL has (`cli_device.bind_wsl_port`).
WSL_ROUTE_PROBE: Final[tuple[str, ...]] = ("ip", "-4", "route", "get", "1.1.1.1")
