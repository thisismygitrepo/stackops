import shlex
import subprocess
import time
from dataclasses import dataclass
from typing import Literal, TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.cloud_transfer_constants import (
    TRANSFER_CHECK_SCRIPT,
    TRANSFER_ENTRY_LIMIT,
    TRANSFER_LOOK_SCRIPT,
    TRANSFER_LOOK_SECONDS,
    TRANSFER_MARK,
    TRANSFER_SAID_LINES,
    TRANSFER_SETTINGS_SECONDS,
    TRANSFER_SSH_OPTIONS,
)
from stackops.scripts.python.helpers.helpers_webui.other_machines_links import LinkProblem, find_ssh
from stackops.utils.ssh_utils.open_ssh_config import parse_open_ssh_config

# Why a machine was not reached, as far as SSH's own words tell. `sign_in` and `new_machine` are ones the transfer itself can still get past,
# since it runs in a terminal and can ask: for a password, or whether to trust a machine it meets for the first time.
type Unreached = Literal["no_ssh", "timeout", "refused", "unknown_name", "no_route", "sign_in", "new_machine", "changed_machine", "failed"]
SSH_WORDS: tuple[tuple[str, Unreached], ...] = (
    ("REMOTE HOST IDENTIFICATION HAS CHANGED", "changed_machine"),
    ("Host key verification failed", "new_machine"),
    ("Permission denied", "sign_in"),
    ("Too many authentication failures", "sign_in"),
    ("Could not resolve hostname", "unknown_name"),
    ("Connection refused", "refused"),
    ("No route to host", "no_route"),
    ("Network is unreachable", "no_route"),
    ("timed out", "timeout"),
)


# What SSH would use for a machine, read from its settings without connecting. Empty where they could not be read.
class MachineSettings(TypedDict):
    address: str
    user: str
    port: str
    through: str


# How one look at a machine went. `lines` is what the look printed after its mark; without `reached`, `reason` and `said` tell why.
@dataclass(frozen=True, slots=True)
class Answer:
    reached: bool
    looked: bool
    seconds: float
    lines: tuple[str, ...]
    reason: Unreached | None
    said: str


class MachineCheck(TypedDict):
    machine: str
    settings: MachineSettings
    reached: bool
    looked: bool
    seconds: float
    reason: Unreached | None
    said: str
    home: str
    user: str
    system: str
    stackops: bool
    uv: bool


type PlaceKind = Literal["folder", "file", "missing", "closed", "other", ""]
PLACE_KINDS: frozenset[str] = frozenset({"folder", "file", "missing", "closed", "other"})


class RemoteEntry(TypedDict):
    name: str
    kind: Literal["folder", "file"]


class RemoteLook(TypedDict):
    reached: bool
    looked: bool
    seconds: float
    reason: Unreached | None
    said: str
    kind: PlaceKind
    path: str
    home: str
    size: int | None
    entries: list[RemoteEntry]
    truncated: bool


def ask_machine(machine: str, script: str) -> Answer:
    found = find_ssh()
    if isinstance(found, LinkProblem):
        return Answer(reached=False, looked=False, seconds=0.0, lines=(), reason="no_ssh", said=found.message)
    ssh, environment = found
    options = [part for option in TRANSFER_SSH_OPTIONS for part in ("-o", option)]
    started = time.monotonic()
    # The script goes in on standard input and the command is the one word `sh`, so nothing of it passes through the other machine's own shell.
    try:
        finished = subprocess.run(
            [ssh, "-T", *options, "--", machine, "sh"], input=script, env=environment, capture_output=True, encoding="utf-8", errors="replace", timeout=TRANSFER_LOOK_SECONDS, check=False
        )
    except subprocess.TimeoutExpired:
        return Answer(reached=False, looked=False, seconds=time.monotonic() - started, lines=(), reason="timeout", said="")
    seconds = time.monotonic() - started
    said = " ".join([line.strip() for line in finished.stderr.splitlines() if line.strip() != ""][-TRANSFER_SAID_LINES:])
    if finished.returncode == 255:
        reason: Unreached = "failed"
        for words, found_reason in SSH_WORDS:
            if words in finished.stderr:
                reason = found_reason
                break
        return Answer(reached=False, looked=False, seconds=seconds, lines=(), reason=reason, said=said)
    printed = finished.stdout.splitlines()
    # No mark: the machine let this one in and then had no `sh` to run the look with, as a Windows machine does not.
    if TRANSFER_MARK not in printed:
        return Answer(reached=True, looked=False, seconds=seconds, lines=(), reason=None, said=said)
    return Answer(reached=True, looked=True, seconds=seconds, lines=tuple(printed[printed.index(TRANSFER_MARK) + 1 :]), reason=None, said=said)


def read_machine_settings(machine: str) -> MachineSettings:
    empty: MachineSettings = {"address": "", "user": "", "port": "", "through": ""}
    found = find_ssh()
    if isinstance(found, LinkProblem):
        return empty
    ssh, environment = found
    try:
        finished = subprocess.run([ssh, "-G", "-T", "--", machine], env=environment, capture_output=True, encoding="utf-8", errors="replace", timeout=TRANSFER_SETTINGS_SECONDS, check=False)
        options = parse_open_ssh_config(config_text=finished.stdout) if finished.returncode == 0 else {}
    except (subprocess.TimeoutExpired, ValueError):
        return empty
    through = str(options.get("proxyjump", ""))
    return {"address": str(options.get("hostname", "")), "user": str(options.get("user", "")), "port": str(options.get("port", "")), "through": "" if through.lower() == "none" else through}


def check_machine(machine: str) -> MachineCheck:
    answer = ask_machine(machine=machine, script=TRANSFER_CHECK_SCRIPT)
    facts = dict(line.split("=", 1) for line in answer.lines if "=" in line)
    return {
        "machine": machine, "settings": read_machine_settings(machine=machine), "reached": answer.reached, "looked": answer.looked, "seconds": round(answer.seconds, 2),
        "reason": answer.reason, "said": answer.said, "home": facts.get("home", ""), "user": facts.get("user", ""), "system": facts.get("system", ""),
        "stackops": facts.get("stackops") == "yes", "uv": facts.get("uv") == "yes",
    }


# A path as the transfer command reads it on the other machine: from the home folder unless it starts at the root.
def place_word(path: str) -> str:
    if path.startswith("/"):
        return shlex.quote(path)
    inside = path.removeprefix("~").lstrip("/")
    return '"$HOME"' if inside == "" else f'''"$HOME"/{shlex.quote(inside)}'''


def look_at_place(machine: str, path: str) -> RemoteLook:
    answer = ask_machine(machine=machine, script=TRANSFER_LOOK_SCRIPT.replace("{place}", place_word(path)).replace("{limit}", str(TRANSFER_ENTRY_LIMIT + 1)))
    # A folder's names follow the line `entries`; what stands ahead of it is what the place is.
    listing = answer.lines.index("entries") if "entries" in answer.lines else len(answer.lines)
    facts = dict(line.split("=", 1) for line in answer.lines[:listing] if "=" in line)
    names = [name for name in answer.lines[listing + 1 :] if name not in ("", "./", "../")]
    entries: list[RemoteEntry] = [{"name": name.removesuffix("/"), "kind": "folder" if name.endswith("/") else "file"} for name in names[:TRANSFER_ENTRY_LIMIT]]
    kind = facts.get("kind", "")
    return {
        "reached": answer.reached, "looked": answer.looked, "seconds": round(answer.seconds, 2), "reason": answer.reason, "said": answer.said,
        "kind": cast(PlaceKind, kind if kind in PLACE_KINDS else ""),
        "path": facts.get("path", ""), "home": facts.get("home", ""), "size": int(facts["size"]) if facts.get("size", "").isdecimal() else None,
        "entries": entries, "truncated": len(names) > TRANSFER_ENTRY_LIMIT,
    }
