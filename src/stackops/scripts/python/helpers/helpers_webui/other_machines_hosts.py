import glob
import re
import subprocess
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.constants import MACHINE_CHECK_SECONDS, MACHINE_NAME_PATTERN, SSH_CONFIG_INCLUDE_DEPTH, SSH_GIT_HOSTS
from stackops.utils.ssh_utils.open_ssh_config import parse_open_ssh_config

CONFIG_LINE = re.compile(r"([A-Za-z]+)[ \t]*=?[ \t]*(.*)")
CONFIG_WORD = re.compile(r'"([^"]*)"|(\S+)')


class SshHost(TypedDict):
    name: str
    address: str


class HostBlock(TypedDict):
    names: list[str]
    settings: dict[str, str]


# How SSH gets to a machine, as its settings resolve: the machines it goes through first, and whether any connection on the way is made by a
# command of the person's own. Such a command can do anything each time it runs (one opens a sign-in page in the browser), so a machine
# reached through one is only ever contacted on a press of a button.
class HostRoute(TypedDict):
    jumps: list[str]
    proxy_command: bool


# The machines the SSH config names, in its order. Design choice: the file is read here and not asked of `ssh -G`, which answers for one name
# at a time and cannot list them. Only `Host` lines count, so a name that exists through a `Match` block alone is not offered.
def read_ssh_hosts() -> list[SshHost]:
    ssh_folder = Path.home().joinpath(".ssh")
    blocks: list[HostBlock] = []

    def read_file(path: Path, depth: int) -> None:
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:  # No SSH config, or an `Include` of a file that is not there, which SSH also passes over.
            return
        block: HostBlock | None = None
        for line in text.splitlines():
            parts = CONFIG_LINE.fullmatch(line.strip())
            if parts is None:  # Empty lines and comments.
                continue
            keyword = parts.group(1).lower()
            words = [quoted or bare for quoted, bare in CONFIG_WORD.findall(parts.group(2))]
            match keyword:
                case "host" | "match":
                    block = {"names": words if keyword == "host" else [], "settings": {}}
                    blocks.append(block)
                case "hostname" | "user" if block is not None and words:
                    block["settings"].setdefault(keyword, words[0])  # SSH keeps the first value it meets.
                case "include" if depth < SSH_CONFIG_INCLUDE_DEPTH:
                    for word in words:
                        pattern = Path(word).expanduser()
                        for included in sorted(glob.glob(str(pattern if pattern.is_absolute() else ssh_folder.joinpath(pattern)))):
                            read_file(Path(included), depth + 1)
                case _:
                    continue

    read_file(ssh_folder.joinpath("config"), 0)
    hosts: dict[str, SshHost] = {}
    for block in blocks:
        address = block["settings"].get("hostname", "")
        target = (address or " ".join(block["names"])).lower()
        if block["settings"].get("user", "").lower() == "git" or any(word == host or word.endswith(f""".{host}""") for word in target.split() for host in SSH_GIT_HOSTS):
            continue
        names = [name for name in block["names"] if re.fullmatch(MACHINE_NAME_PATTERN, name) is not None]
        # Several names with one fixed address are one machine, so the first stands for it. Without an address, or with one built from the
        # name (%h), each name is a machine of its own.
        for name in names[:1] if address != "" and "%" not in address else names:
            hosts.setdefault(name, {"name": name, "address": address})
    return list(hosts.values())


# Asks `ssh -G`, which resolves the settings for one name and connects to nothing. Settings that cannot be read count as a route with a
# command on it: the careful answer, which leaves every connection to the person.
def read_host_route(ssh: str, environment: dict[str, str], name: str) -> HostRoute:
    route: HostRoute = {"jumps": [], "proxy_command": False}
    pending = [name]
    seen: set[str] = set()
    while pending:
        host = pending.pop()
        if host in seen:
            continue
        seen.add(host)
        # A jump written in a way this does not hand to SSH (an IPv6 address in brackets) is not asked about, and counts the careful way.
        if re.fullmatch(MACHINE_NAME_PATTERN, host) is None:
            route["proxy_command"] = True
            continue
        try:
            resolved = subprocess.run([ssh, "-G", "-T", "--", host], env=environment, capture_output=True, encoding="utf-8", errors="replace", timeout=MACHINE_CHECK_SECONDS, check=False)
            options = parse_open_ssh_config(config_text=resolved.stdout) if resolved.returncode == 0 else None
        except (subprocess.TimeoutExpired, ValueError):
            options = None
        if options is None:
            route["proxy_command"] = True
            continue
        if str(options.get("proxycommand", "none")).lower() != "none":
            route["proxy_command"] = True
        jumps = str(options.get("proxyjump", "none"))
        for jump in [] if jumps.lower() == "none" else jumps.split(","):
            # A jump is written [user@]host[:port] or as an ssh:// address; the host is the part SSH has settings for.
            jump_host = jump.strip().removeprefix("ssh://").rpartition("@")[2].partition(":")[0].partition("/")[0]
            route["jumps"].append(jump_host)
            pending.append(jump_host)
    return route
