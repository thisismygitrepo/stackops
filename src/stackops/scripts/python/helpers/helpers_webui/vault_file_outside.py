import os
import stat
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import cast

from stackops.scripts.python.helpers.helpers_webui.vault_file_constants import VAULT_CHECK_WORDS, VAULT_GIT_SECONDS, VaultCheckRule, VaultCheckState
from stackops.scripts.python.helpers.helpers_webui.vault_file_findings import VaultCheckLine, VaultFinding
from stackops.utils.managed_files import get_managed_file_spec, managed_schema_path


# What a few checks made of a file: the things found, and a line for each check that found nothing or could not run.
@dataclass(frozen=True)
class VaultOutcome:
    findings: list[VaultFinding]
    lines: list[VaultCheckLine]


def check_line(rule: VaultCheckRule, state: VaultCheckState, detail: str) -> VaultCheckLine:
    return {"rule": rule, "state": state, "title": VAULT_CHECK_WORDS[rule][0], "detail": detail or VAULT_CHECK_WORDS[rule][1]}


# Whether this account owns the file, which decides whether it can change the file's permissions. Windows keeps that somewhere else.
def owns_file(status: os.stat_result) -> bool:
    return os.name == "nt" or status.st_uid == os.getuid()


# What surrounds the file, whatever is written in it: who else can open it, whether git would take it along, and the schema file beside it.
# `payload` is the file read as JSON, or None where it does not read.
def look_outside(path: Path, status: os.stat_result, payload: object | None) -> VaultOutcome:
    findings: list[VaultFinding] = []
    lines: list[VaultCheckLine] = []
    mode = stat.S_IMODE(status.st_mode)
    if os.name == "nt":
        lines.append(check_line(rule="private", state="skipped", detail="Windows keeps who may open a file where this check does not look."))
    elif mode & 0o077 == 0:
        lines.append(check_line(rule="private", state="good", detail=""))
    else:
        reads, writes = bool(mode & 0o044), bool(mode & 0o022)
        who = "Every account on this machine" if mode & 0o006 else "Every account in the file's group"
        owned = owns_file(status)
        findings.append({
            "rule": "private", "check": "private", "level": "warn", "places": [], "said": "", "fix": "protect" if owned else "",
            "title": f"""{who} can {"read and change" if reads and writes else "change" if writes else "read"} it""",
            "why": "Every value in the file is written out in full, so whoever can open the file has them all. A vault file is meant for its owner alone."
            + ("" if owned else " It belongs to another account, and only that account can close it off."),
        })
    git = _git_finding(path)
    match git:
        case str():
            lines.append(check_line(rule="git", state="skipped" if git.startswith("git ") else "good", detail=git))
        case _:
            findings.append(git)
    spec = get_managed_file_spec("secrets")
    schema_path = managed_schema_path(spec=spec, data_path=path)
    named = isinstance(payload, dict) and "$schema" in cast(dict[str, object], payload)
    schema_why = "The vault works without it. A text editor uses it to check the vault file as you type."
    if not schema_path.is_file():
        findings.append({"rule": "schema", "check": "schema", "level": "note", "title": "Its schema file is missing", "why": schema_why, "places": [], "fix": "schema", "said": ""})
    elif schema_path.read_text(encoding="utf-8") != spec.schema_source_path.read_text(encoding="utf-8"):
        findings.append({
            "rule": "schema", "check": "schema", "level": "note", "title": "Its schema file is from another version of StackOps", "why": schema_why, "places": [], "fix": "schema", "said": "",
        })
    elif isinstance(payload, dict) and not named:
        findings.append({
            "rule": "schema", "check": "schema", "level": "note", "title": "The vault file does not name its schema file", "places": [], "fix": "schema", "said": "",
            "why": "The schema file is beside it, but a text editor only uses it when a line at the top of the vault file names it. The vault works without that line.",
        })
    else:
        lines.append(check_line(rule="schema", state="good", detail=""))
    return VaultOutcome(findings=findings, lines=lines)


def run_git(folder: Path, arguments: list[str]) -> subprocess.CompletedProcess[str] | None:
    try:
        return subprocess.run(["git", "-C", str(folder), *arguments], capture_output=True, text=True, check=False, timeout=VAULT_GIT_SECONDS)
    except (OSError, subprocess.TimeoutExpired):
        return None


# What git would do with the file: a finding when it keeps the file or would take it along, else a sentence saying why it leaves it alone.
# A sentence that starts with "git " says the check could not be made.
def _git_finding(path: Path) -> VaultFinding | str:
    top = run_git(folder=path.parent, arguments=["rev-parse", "--show-toplevel"])
    if top is None:
        return "git is not installed here, or did not answer, so this was not checked."
    if top.returncode != 0:
        return VAULT_CHECK_WORDS["git"][1]
    root = top.stdout.strip()
    tracked = run_git(folder=path.parent, arguments=["ls-files", "--error-unmatch", "--", path.name])
    ignored = run_git(folder=path.parent, arguments=["check-ignore", "-q", "--", path.name])
    remotes = run_git(folder=path.parent, arguments=["remote"])
    if tracked is None or ignored is None or remotes is None:
        return "git did not answer, so this was not checked."
    names = remotes.stdout.split()
    sent = f""", which is sent to {" and ".join(names)}""" if names else ""
    if tracked.returncode == 0:
        return {
            "rule": "git", "check": "git", "level": "warn", "title": "Git keeps this file", "places": [], "fix": "", "said": "",
            "why": f"""It is part of the repository at {root}{sent}. Whoever has the repository has every value in the file, and taking the file out later leaves the old values in the repository's history.""",
        }
    if ignored.returncode == 0:
        return f"""It is inside the repository at {root}, which is told to leave it out."""
    return {
        "rule": "git", "check": "git", "level": "warn", "title": "Nothing tells git to leave this file out", "places": [], "fix": "ignore", "said": "",
        "why": f"""It is inside the repository at {root}{sent}. The next time everything there is added to a commit, the vault file goes along, with every value in it.""",
    }
