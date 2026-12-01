import ipaddress
import re
import subprocess

from stackops.scripts.python.helpers.helpers_webui.network_tools_constants import (
    NETSH_COMMAND,
    POWERSHELL_COMMAND,
    POWERSHELL_READ_SECONDS,
    TOOLS_READ_SECONDS,
    TYPED_TEXT_LIMIT,
    WSL_RULE_PREFIX,
)
from stackops.scripts.python.helpers.helpers_webui.network_tools_model import FirewallRule, PortBinding, PortSpec, WindowsSide
from stackops.scripts.python.helpers.helpers_webui.network_tools_wsl import read_side
from stackops.utils.ssh_utils.wsl_helper import normalize_port_spec_for_firewall

PORT_PROXY_ARGUMENTS = ("interface", "portproxy", "show", "v4tov4")
# One line for each rule the firewall command made, as `True|WSL Ports 8080` or `False|...`.
RULES_SCRIPT = f"""Get-NetFirewallRule -DisplayName '{WSL_RULE_PREFIX}*' -ErrorAction SilentlyContinue | ForEach-Object {{ "$($_.Enabled)|$($_.DisplayName)" }}"""
PORT_PART = re.compile(r"(\d+)(?:\s*-\s*(\d+))?")


# What a Windows program printed, or None when it is missing, failed or took too long. Windows programs answer in the console's own
# encoding, so a character that is not ASCII is replaced, never refused.
def _read_windows(command: list[str], seconds: float) -> str | None:
    try:
        result = subprocess.run(command, capture_output=True, text=True, errors="replace", check=False, timeout=seconds, stdin=subprocess.DEVNULL)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return result.stdout if result.returncode == 0 else None


# The ports Windows passes on, from the table `netsh` prints. Its headings follow the language of Windows, so only the rows are read:
# four columns, an address and a port twice over.
def parse_port_proxies(text: str) -> list[PortBinding]:
    bindings: list[PortBinding] = []
    for line in text.splitlines():
        fields = line.split()
        if len(fields) != 4 or not fields[1].isdecimal() or not fields[3].isdecimal():
            continue
        try:
            ipaddress.ip_address(fields[2])
        except ValueError:
            continue
        bindings.append({"listen_address": fields[0], "listen_port": int(fields[1]), "connect_address": fields[2], "connect_port": int(fields[3])})
    return bindings


def parse_firewall_rules(text: str) -> list[FirewallRule]:
    rules: list[FirewallRule] = []
    for line in text.splitlines():
        enabled, separator, name = line.strip().partition("|")
        if separator == "" or not name.startswith(WSL_RULE_PREFIX):
            continue
        rules.append({"name": name, "ports": name.removeprefix(WSL_RULE_PREFIX), "enabled": enabled == "True"})
    return rules


# What Windows holds for WSL: the ports it passes on and the firewall rules the firewall command made. Both are only read, and neither
# reading needs administrator rights. It takes a second or more, so the page asks for it apart from everything else.
def read_windows_side() -> WindowsSide:
    if read_side() not in ("wsl", "windows"):
        return {"bindings": None, "rules": None}
    proxies = _read_windows([NETSH_COMMAND, *PORT_PROXY_ARGUMENTS], TOOLS_READ_SECONDS)
    rules = _read_windows([POWERSHELL_COMMAND, "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", RULES_SCRIPT], POWERSHELL_READ_SECONDS)
    return {"bindings": None if proxies is None else parse_port_proxies(proxies), "rules": None if rules is None else parse_firewall_rules(rules)}


# The ports typed for the firewall, checked before anything runs. Each part is looked at first, so what is wrong can be said in plain
# words; the firewall command's own reading then gives the form it will use and the name of the rule it will make.
def check_port_spec(text: str) -> PortSpec:
    answer: PortSpec = {"ok": False, "problem": "", "parts": [], "count": 0, "rule": ""}
    if len(text) > TYPED_TEXT_LIMIT:
        return {**answer, "problem": "That is too long to be a list of ports."}
    count = 0
    for part in (piece.strip() for piece in text.split(",")):
        if part == "":
            continue
        shape = PORT_PART.fullmatch(part)
        if shape is None:
            return {**answer, "problem": f"""{part} is not a port. Write single ports such as 8080 and ranges such as 3000-3005, with commas between them."""}
        first = int(shape.group(1))
        last = first if shape.group(2) is None else int(shape.group(2))
        if not 1 <= first <= 65_535 or not 1 <= last <= 65_535:
            return {**answer, "problem": f"""{part} is out of range. A port is a number from 1 to 65535."""}
        if first > last:
            return {**answer, "problem": f"""{part} runs backwards. Write the smaller number first."""}
        count += last - first + 1
    if count == 0:
        return answer
    try:
        normalized, description = normalize_port_spec_for_firewall(text)
    except ValueError as error:
        return {**answer, "problem": str(error)}
    return {"ok": True, "problem": "", "parts": normalized.split(","), "count": count, "rule": f"""{WSL_RULE_PREFIX}{description}"""}
