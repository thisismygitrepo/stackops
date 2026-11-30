import json
import shlex
from pathlib import Path
from typing import Literal, TypedDict
from urllib import error, request

import psutil

import stackops.utils.network.address as address_helper
from stackops.scripts.python.helpers.helpers_webui.network_share_constants import (
    ALL_INTERFACES,
    CODE_NAMES,
    FOLDER_TOOLS,
    NGROK_API,
    NGROK_API_SECONDS,
    SHARE_COMMAND_NAMES,
    TERMINAL_TOOL,
    TRANSFER_TOOL,
    TTYD_VALUE_OPTIONS,
    TUNNEL_TOOL,
)

type ShareKind = Literal["folder", "terminal", "workspace", "tunnel", "send", "receive"]


# One program that is sharing something from this machine right now, read from its command line. It is named by its process ID together
# with its start time. `keeper` is the process ID of the StackOps command that started it and still watches it, when there is one. A
# password on the command line is never passed on: `protected` only says there is one.
class RunningShare(TypedDict):
    kind: ShareKind
    tool: str
    pid: int
    started: float
    port: int | None
    subject: str
    url: str
    local_url: str
    public_url: str
    user: str
    protected: bool | None
    keeper: int | None


def _option(arguments: list[str], names: tuple[str, ...]) -> str | None:
    for index, token in enumerate(arguments):
        for name in names:
            if token == name and index + 1 < len(arguments):
                return arguments[index + 1]
            if token.startswith(f"""{name}="""):
                return token.split("=", 1)[1]
    return None


def _port(text: str | None) -> int | None:
    return int(text) if text is not None and text.isdecimal() else None


def _addresses(listens_on: str, port: int | None, lan: str, scheme: str, tail: str) -> tuple[str, str]:
    if port is None:
        return "", ""
    reached = lan if listens_on in ALL_INTERFACES else listens_on
    return (f"""{scheme}://{reached}:{port}{tail}""" if reached != "" else ""), f"""{scheme}://localhost:{port}{tail}"""


def _read_one(name: str, arguments: list[str], lan: str) -> tuple[ShareKind, int | None, str, str, str, str, bool | None] | None:
    rest = arguments[1:]
    if name in FOLDER_TOOLS:
        port = _port(_option(rest, ("--port", "-p")))
        credential = _option(rest, ("--auth",)) if name == "miniserve" else None
        user = credential.split(":", 1)[0] if credential is not None else (_option(rest, ("--username",)) or "") if name == "easy-sharing" else ""
        listens_on = _option(rest, ("--address", "--interfaces", "--fqdn")) or ""
        subject = _option(rest, ("--root",)) if name == "filebrowser" else rest[-1] if len(rest) > 0 and not rest[-1].startswith("-") else None
        protected = None if name == "filebrowser" else False if name == "qrcp" else user != ""
        return "folder", port, subject or "", *_addresses(listens_on, port, lan, "http", "/"), user, protected
    if name == TERMINAL_TOOL:
        position = 0
        while position < len(rest) and rest[position].startswith("-"):
            position += 2 if rest[position] in TTYD_VALUE_OPTIONS else 1
        credential = _option(rest[:position], ("--credential", "-c"))
        scheme = "https" if "--ssl" in rest[:position] or "-S" in rest[:position] else "http"
        port = _port(_option(rest[:position], ("--port", "-p")))
        return "terminal", port, shlex.join(rest[position:]), *_addresses(_option(rest[:position], ("--interface", "-i")) or "", port, lan, scheme, "/"), "" if credential is None else credential.split(":", 1)[0], credential is not None
    if name == TRANSFER_TOOL:
        if "send" in rest:
            return "send", None, rest[-1] if not rest[-1].startswith("-") else "", "", "", "", None
        return "receive", None, _option(rest, ("--out",)) or "", "", "", "", None
    if name in CODE_NAMES and "serve-web" in rest:
        port = _port(_option(rest, ("--port",)))
        token = _option(rest, ("--connection-token",))
        base = (_option(rest, ("--server-base-path",)) or "").strip("/")
        tail = f"""/{base}/""" if base != "" else "/"
        url, local_url = _addresses(_option(rest, ("--host",)) or "127.0.0.1", port, lan, "http", tail if token is None else f"""{tail}?tkn={token}""")
        return "workspace", port, _option(rest, ("--default-folder",)) or "", url, local_url, "", "--without-connection-token" not in rest
    if name in CODE_NAMES and len(rest) > 0 and rest[0] == "tunnel" and (len(rest) == 1 or rest[1].startswith("-") or rest[1:3] == ["service", "internal-run"]):
        tunnel_name = _option(rest, ("--name",)) or ""
        return "tunnel", None, tunnel_name, f"""https://vscode.dev/tunnel/{tunnel_name}""" if tunnel_name != "" else "", "", "", True
    return None


# The public addresses ngrok hands out, by the local port each one leads to. Asked of ngrok's own local page, which answers at once or not at all.
def _read_public_urls() -> dict[int, str]:
    try:
        with request.urlopen(NGROK_API, timeout=NGROK_API_SECONDS) as response:
            payload: object = json.load(response)
    except (error.URLError, OSError, ValueError):
        return {}
    found: dict[int, str] = {}
    tunnels: object = payload.get("tunnels", []) if isinstance(payload, dict) else []
    for tunnel in tunnels if isinstance(tunnels, list) else []:
        config: object = tunnel.get("config") if isinstance(tunnel, dict) else None
        local: object = config.get("addr") if isinstance(config, dict) else None
        public: object = tunnel.get("public_url") if isinstance(tunnel, dict) else None
        port = _port(local.rsplit(":", 1)[-1]) if isinstance(local, str) else None
        if port is not None and isinstance(public, str):
            found[port] = public
    return found


def _keeper_of(process: psutil.Process) -> int | None:
    try:
        parent = process.parent()
        words = parent.cmdline() if parent is not None else []
    except psutil.Error:
        return None
    watched = any(word in SHARE_COMMAND_NAMES for word in words) and any("stackops" in word or Path(word).name == "devops" for word in words)
    return parent.pid if parent is not None and watched else None


def read_running_shares() -> list[RunningShare]:
    lan = address_helper.select_lan_ipv4(prefer_vpn=False) or ""
    names = {*FOLDER_TOOLS, TERMINAL_TOOL, TRANSFER_TOOL, *CODE_NAMES}
    shares: list[RunningShare] = []
    tunnelled = False
    for process in psutil.process_iter(["name"]):
        name = Path(process.info["name"] or "").stem.lower()
        tunnelled = tunnelled or name == TUNNEL_TOOL
        if name not in names:
            continue
        try:
            arguments = process.cmdline()
            started = process.create_time()
        except psutil.Error:
            continue
        read = _read_one(name=name, arguments=arguments, lan=lan) if len(arguments) > 0 else None
        if read is None:
            continue
        kind, port, subject, url, local_url, user, protected = read
        shares.append(
            {"kind": kind, "tool": "VS Code" if name in CODE_NAMES else name, "pid": process.pid, "started": started, "port": port, "subject": subject, "url": url, "local_url": local_url, "public_url": "", "user": user, "protected": protected, "keeper": _keeper_of(process)}
        )
    public = _read_public_urls() if tunnelled else {}
    for share in shares:
        share["public_url"] = public.get(share["port"], "") if share["port"] is not None else ""
    return sorted(shares, key=lambda share: share["started"], reverse=True)
