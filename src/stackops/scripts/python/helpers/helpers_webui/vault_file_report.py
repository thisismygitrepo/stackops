import hashlib
import stat
import time
from datetime import date
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.vault_file_advice import advise_on_logins
from stackops.scripts.python.helpers.helpers_webui.vault_file_constants import (
    VAULT_CHECK_ORDER,
    VAULT_CHECKS_OF_JSON,
    VAULT_CHECKS_OF_LOGINS,
    VAULT_FULL_CHECKS_KEPT,
    VaultCheckRule,
    VaultFileState,
    VaultFileVerdict,
)
from stackops.scripts.python.helpers.helpers_webui.vault_file_findings import VaultCheckLine, VaultFinding, find_place
from stackops.scripts.python.helpers.helpers_webui.vault_file_fixes import VaultCheckView, check_vault_path
from stackops.scripts.python.helpers.helpers_webui.vault_file_outside import check_line, look_outside
from stackops.scripts.python.helpers.helpers_webui.vault_file_problem import split_vault_problem
from stackops.scripts.python.helpers.helpers_webui.vault_file_reading import folder_finding, open_vault_text
from stackops.scripts.python.helpers.helpers_webui.vault_file_repairs import CUSTOM_FILE, VaultLocated, locate_vault_file
from stackops.scripts.python.helpers.helpers_webui.vault_file_scan import scan_structure, scan_twice, written_logins
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_views import vault_sources
from stackops.secrets.constants import SECRETS_FILE_VERSION
from stackops.secrets.loader import load_secrets_file
from stackops.utils.managed_files import get_managed_file_spec

# Whether the command's full check is run for this report: `kept` only uses an answer already known for the file as it stands, `run` runs the
# check where there is none, and `fresh` runs it again whatever is known.
type VaultFullMode = Literal["kept", "run", "fresh"]
_LEVELS = ("bad", "warn", "note")
# The full check's answers, by the file and the text it held. It starts a process of its own, so a file that has not changed is not checked twice.
_full_checks: dict[tuple[str, str], VaultCheckView] = {}


def _count(number: int, word: str) -> str:
    return f"""{number} {word}{"" if number == 1 else "s"}"""


class VaultFileHeld(TypedDict):
    logins: int
    secrets: int
    values: int


# The check of one vault file. `version` is the hash of the file as read, empty where it could not be. `lines` are the checks that found
# nothing or did not run, and `order` is every check in the order they are made. `holds` is there for a file whose logins all read, and
# `editable` says its logins can be opened in the Vault page's form, which only knows the page's own files.
class VaultFileReport(TypedDict):
    name: str
    path: str
    state: VaultFileState
    version: str
    bytes: int
    modified: float
    checked: float
    verdict: VaultFileVerdict
    findings: list[VaultFinding]
    lines: list[VaultCheckLine]
    holds: VaultFileHeld | None
    editable: bool
    order: list[VaultCheckRule]


class VaultFileNamed(TypedDict):
    name: str
    path: str


class VaultFilesView(TypedDict):
    files: list[VaultFileNamed]


# The vault files the page works with, the person's own first: it is the one every project reads.
def list_vault_files(base_directory: str) -> VaultFilesView | VaultProblem:
    try:
        sources = vault_sources(base_directory)
    except ValueError as error:
        return VaultProblem(status=400, message=str(error))
    return {"files": [{"name": name, "path": str(path)} for name, path in sorted(sources, key=lambda source: source[0] != "user")]}


# Everything `devops vault validate` can find in one file and what surrounds it, as findings a person can act on. Nothing here returns a value.
def read_vault_report(base_directory: str, source: str, text: str, full: VaultFullMode) -> VaultFileReport | VaultProblem:
    located = locate_vault_file(base_directory=base_directory, source=source, text=text)
    match located:
        case VaultProblem():
            return located
        case VaultLocated():
            name, path = located.name, located.path
    report: VaultFileReport = {
        "name": name, "path": str(path), "state": "missing", "version": "", "bytes": 0, "modified": 0.0, "checked": time.time(),
        "verdict": "missing", "findings": [], "lines": [], "holds": None, "editable": False, "order": list(VAULT_CHECK_ORDER),
    }
    try:
        status = path.stat()
    except (FileNotFoundError, NotADirectoryError):
        return report
    except OSError as error:
        return {**report, "state": "file", "verdict": "broken", "findings": [{
            "rule": "opens", "check": "opens", "level": "bad", "title": "The folder that holds the file cannot be looked into", "places": [], "fix": "", "said": "",
            "why": f"""This account is not allowed in. The machine said: {error.strerror or error}.""",
        }]}
    if not stat.S_ISREG(status.st_mode):
        return {**report, "state": "folder", "verdict": "broken", "findings": [folder_finding()]}
    opened = open_vault_text(path=path, status=status)
    if opened.foreign:
        return {**report, "state": "file", "bytes": status.st_size, "modified": status.st_mtime, "verdict": "broken", "findings": opened.findings}
    findings = [*opened.findings]
    ran: set[VaultCheckRule] = {"opens"}
    details: dict[VaultCheckRule, str] = {}
    lines: list[VaultCheckLine] = []
    held: VaultFileHeld | None = None
    if opened.reading is not None and opened.content is not None:
        ran.update(VAULT_CHECKS_OF_JSON)
        if len(written_logins(opened.reading.payload)) > 0:
            ran.add("logins")
        structure = scan_structure(reading=opened.reading, path=path)
        findings.extend([*structure.findings, *scan_twice(opened.reading)])
        if len(structure.findings) == 0:
            ran.update(VAULT_CHECKS_OF_LOGINS)
            secrets = [secret for login in structure.logins for secret in login["secrets"]]
            held = {"logins": len(structure.logins), "secrets": len(secrets), "values": sum(len(secret["keyValues"]) for secret in secrets)}
            details["logins"] = f"""{_count(held["logins"], "login")}, {_count(held["secrets"], "secret")} and {_count(held["values"], "value")}, each with the fields the vault expects."""
            details["format"] = f"""Version {SECRETS_FILE_VERSION}, the one this StackOps writes."""
            starter_logins = [login["name"] for login in load_secrets_file(get_managed_file_spec("secrets").example_source_path)["entries"]]
            findings.extend(advise_on_logins(logins=structure.logins, version=structure.version, reading=opened.reading, today=date.today(), starter_logins=starter_logins))
            key = (str(path), hashlib.sha256(opened.content).hexdigest())
            answer = None if full == "fresh" else _full_checks.get(key)
            if answer is None and full != "kept":
                answer = check_vault_path(path)
                if answer["verdict"] != "unchecked":
                    if len(_full_checks) >= VAULT_FULL_CHECKS_KEPT:
                        _full_checks.clear()
                    _full_checks[key] = answer
            if answer is None:
                lines.append(check_line(rule="full", state="pending", detail="Every field against the vault's schema. It takes a second or two."))
            elif answer["verdict"] == "valid":
                ran.add("full")
            elif answer["verdict"] == "unchecked" or answer["finding"] is None:
                lines.append(check_line(rule="full", state="failed", detail=f"""The full check could not be run. {answer["trouble"]}"""))
            else:
                parts = split_vault_problem(message=answer["finding"]["said"], path=path)
                findings.append({
                    "rule": "full", "check": "full", "level": "bad", "title": parts.what, "fix": "", "said": parts.said,
                    "why": "The vault's quick reading lets this through, and the full check, which holds every field against the schema, does not.",
                    "places": [find_place(entries=written_logins(opened.reading.payload), lines=opened.reading.lines, login=parts.login, secret=parts.secret, steps=parts.steps, field="", note="")]
                    if parts.login >= 0 else [],
                })
    outside = look_outside(path=path, status=status, payload=None if opened.reading is None else opened.reading.payload)
    findings.extend(outside.findings)
    lines.extend(outside.lines)
    found = {finding["check"] for finding in findings}
    listed = {line["rule"] for line in lines}
    for rule in VAULT_CHECK_ORDER:
        if rule not in found and rule not in listed:
            lines.append(check_line(rule=rule, state="good", detail=details.get(rule, "")) if rule in ran else check_line(rule=rule, state="skipped", detail="It waits until the file reads."))
    levels = {finding["level"] for finding in findings}
    states = {line["state"] for line in lines}
    return {
        **report,
        "state": "file",
        "version": "" if opened.content is None else hashlib.sha256(opened.content).hexdigest(),
        "bytes": status.st_size,
        "modified": status.st_mtime,
        "verdict": "broken" if "bad" in levels else "checking" if "pending" in states else "attention" if "warn" in levels else "unchecked" if "failed" in states else "passes",
        "findings": sorted(findings, key=lambda finding: (_LEVELS.index(finding["level"]), VAULT_CHECK_ORDER.index(finding["check"]) if finding["check"] else len(VAULT_CHECK_ORDER))),
        "lines": sorted(lines, key=lambda line: VAULT_CHECK_ORDER.index(line["rule"])),
        "holds": held,
        "editable": held is not None and name != CUSTOM_FILE,
    }
