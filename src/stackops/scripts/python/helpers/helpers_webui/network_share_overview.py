import getpass
import os
import platform
import secrets
import shutil
import signal
import socket
import time
from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict, cast

import stackops.utils.network.address as address_helper
from stackops.scripts.python.helpers.helpers_webui.machine_processes_stop import StopOutcome, has_ended, stop_processes
from stackops.scripts.python.helpers.helpers_webui.network_share_constants import (
    ATTACH_COMMANDS,
    KEEPER_POLL_SECONDS,
    KEEPER_WAIT_SECONDS,
    SECRET_FOLDER_PARTS,
    SECRET_KEPT_SECONDS,
    SECRET_LENGTH_LIMIT,
    SHARE_TOOLS,
    SHELL_NAMES,
)
from stackops.scripts.python.helpers.helpers_webui.network_share_scan import RunningShare, read_running_shares
from stackops.scripts.python.helpers.helpers_webui.terminal_multiplexer_sessions import read_running_sessions
from stackops.scripts.python.helpers.helpers_webui.terminal_multiplexer_views import MultiplexerProblem
from stackops.utils.source_of_truth import DOTFILES_SSL_ORIGIN_SERVER_CERT_PATH, DOTFILES_SSL_ORIGIN_SERVER_KEY_PATH


@dataclass(frozen=True, slots=True)
class ShareProblem:
    status: int
    message: str


class InterfaceAddress(TypedDict):
    interface: str
    address: str


# What every Share page needs to know about this machine before anything is started: who the shares sign in as, where the machine is reached,
# whether a quick password is set (never the password itself), whether the certificate a terminal is served over HTTPS with is there, which of
# the programs are installed, and what is being shared right now.
class ShareOverview(TypedDict):
    user: str
    host: str
    lan_address: str
    addresses: list[InterfaceAddress]
    quick_password: bool
    ssl_ready: bool
    tools: dict[str, bool]
    running: list[RunningShare]


class StopAnswer(TypedDict):
    outcome: StopOutcome
    error: str | None


# Something a shared terminal can open with: a shell that is installed, or a session that is running in a multiplexer right now.
class TerminalStart(TypedDict):
    kind: str
    name: str
    command: str


def _has_quick_password() -> bool:
    from stackops.secrets.readers import read_quick_password

    try:
        return read_quick_password() != ""
    except Exception:
        return False


def read_share_overview() -> ShareOverview:
    return {
        "user": getpass.getuser(),
        "host": socket.gethostname(),
        "lan_address": address_helper.select_lan_ipv4(prefer_vpn=False) or "",
        "addresses": [{"interface": found.interface, "address": found.ipv4_address} for found in address_helper.get_all_interface_ipv4_addresses()],
        "quick_password": _has_quick_password(),
        "ssl_ready": DOTFILES_SSL_ORIGIN_SERVER_CERT_PATH.is_file() and DOTFILES_SSL_ORIGIN_SERVER_KEY_PATH.is_file(),
        "tools": {tool: shutil.which(tool) is not None for tool in SHARE_TOOLS},
        "running": read_running_shares(),
    }


def read_terminal_starts() -> list[TerminalStart]:
    starts: list[TerminalStart] = [{"kind": "shell", "name": shell, "command": shell} for shell in SHELL_NAMES if shutil.which(shell) is not None]
    for multiplexer, attach in ATTACH_COMMANDS.items():
        view = read_running_sessions(name=multiplexer)
        if not isinstance(view, MultiplexerProblem):
            starts.extend({"kind": multiplexer, "name": name, "command": attach.format(name=name)} for name in view["names"])
    return starts


# Stops one share the scan lists. A share that a StackOps command started and watches is stopped through that command, which then also takes
# down the tunnel it opened beside it and tidies up. Any other share is ended itself, with the ngrok that leads to its port.
def stop_share(body: object) -> StopAnswer | ShareProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    pid, started = payload.get("pid"), payload.get("started")
    if not isinstance(pid, int) or isinstance(pid, bool) or not isinstance(started, int | float) or isinstance(started, bool):
        return ShareProblem(status=400, message="Name the share by `pid` and `started`.")
    running = read_running_shares()
    share = next((found for found in running if found["pid"] == pid and found["started"] == float(started)), None)
    if share is None:
        return {"outcome": "already_gone", "error": None}
    if share["keeper"] is not None and platform.system() != "Windows":
        try:
            os.kill(share["keeper"], signal.SIGINT)
        except OSError:
            pass
        else:
            deadline = time.monotonic() + KEEPER_WAIT_SECONDS
            while time.monotonic() < deadline:
                if has_ended({"pid": share["pid"], "started": share["started"]}):
                    return {"outcome": "stopped", "error": None}
                time.sleep(KEEPER_POLL_SECONDS)
    result = stop_processes({"targets": [{"pid": share["pid"], "started": share["started"]}], "force": False})[0]
    return {"outcome": result["outcome"], "error": result["error"]}


def _secret_folder() -> Path:
    return Path.home().joinpath(*SECRET_FOLDER_PARTS)


# Saves a password typed in the page where the share command can read it (`--password-file`), so it is in no run's arguments. Files left
# behind by earlier starts are swept on the way.
def write_secret(body: object) -> dict[str, str] | ShareProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    password = payload.get("password")
    if not isinstance(password, str) or password == "" or len(password) > SECRET_LENGTH_LIMIT or "\n" in password or "\r" in password:
        return ShareProblem(status=400, message="A password is one line of text.")
    folder = _secret_folder()
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    for old in folder.iterdir():
        if time.time() - old.stat().st_mtime > SECRET_KEPT_SECONDS:
            old.unlink(missing_ok=True)
    target = folder / f"""{secrets.token_hex(12)}.txt"""
    descriptor = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8") as destination:
        destination.write(password)
    return {"path": str(target)}


def remove_secret(path: str) -> dict[str, bool] | ShareProblem:
    target = Path(path)
    if target.parent != _secret_folder() or target.suffix != ".txt":
        return ShareProblem(status=400, message="That is not a password file of this page.")
    target.unlink(missing_ok=True)
    return {"removed": True}

