import re
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Final

from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_constants import ALERTS_FOLDER, STRAY_ALERTS_FILE
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_file import parse_alert
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_store import write_new_alert
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_instruction_models import MigrationReport


# Texts StackOps shipped before a brain kept an install record: (number of lines, SHA-256 of the text with \n line ends).
KNOWN_EARLIER_TEXTS: Final[dict[str, tuple[tuple[int, str], ...]]] = {
    "AGENTS.md": (
        (31, "aeddff6da0bb4727fa9aceeaba5fc62aeb651cf80999c0c7139bc0240f1dd13d"),
        (28, "65b3a624e66335e0410dff6e9494b5465ace92d92a16e823cefc40eb2af03d20"),
    ),
    "guidelines/secrets.md": (
        (7, "0e252a0a26c3eca35517d6dfd31e6b931dbdc9507ee0437f379fc82e188247a1"),
        (8, "beffc987eb704ecf433d5282b2b1ac687d3b6b83ecf0ef7cd18c513347f90263"),
    ),
    "guidelines/browser.md": ((4, "db7185e33c68cda139c6bc4aff536ccb30a0d4cc7d2c81fd2cf4ac27fe5da3b4"),),
    "guidelines/computer.md": ((4, "c1ee65a1a08ad3f7887e4f57f370a3586e395296b9da9e003be18bc32c76de17"),),
}

ALERTS_STEP_ID: Final[str] = "alerts-file-to-folder"
ALERTS_BACKUP_PARTS: Final[tuple[str, ...]] = (".ai", "stackops")
TOP_NOTES_TITLE: Final[str] = f"""Notes at the top of {STRAY_ALERTS_FILE}"""

_MONTHS: Final[tuple[str, ...]] = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
_MONTH_WORDS: Final[str] = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec"
_AFTER_DAY: Final[str] = r"[ \t]*(?:[" + re.escape("-:," + chr(0x2013) + chr(0x2014)) + r"][ \t]*)?(.*)"
_ISO_DAY: Final[re.Pattern[str]] = re.compile(r"(\d{4})-(\d{2})-(\d{2})" + _AFTER_DAY)
_MONTH_FIRST_DAY: Final[re.Pattern[str]] = re.compile(
    r"(" + _MONTH_WORDS + r")\.?[ \t]+(\d{1,2})(?:st|nd|rd|th)?,?[ \t]+(\d{4})" + _AFTER_DAY, re.IGNORECASE
)
_DAY_FIRST_DAY: Final[re.Pattern[str]] = re.compile(
    r"(\d{1,2})(?:st|nd|rd|th)?[ \t]+(" + _MONTH_WORDS + r")\.?,?[ \t]+(\d{4})" + _AFTER_DAY, re.IGNORECASE
)
_ENTRY_HEADING: Final[re.Pattern[str]] = re.compile(r"##[ \t]+(.+?)[ \t]*#*[ \t]*")
_CODE_FENCE: Final[re.Pattern[str]] = re.compile(r" {0,3}(`{3,}|~{3,})")
_CLOSING_STATUS: Final[re.Pattern[str]] = re.compile(r"[ \t>*_\-]*status[ \t*_]*:[ \t*_]*(?:closed|resolved)\b[ \t*_]*(.*?)[ \t*_.]*", re.IGNORECASE)


@dataclass(frozen=True, slots=True)
class _OldEntry:
    title: str
    day: str
    is_closed: bool
    closed_day: str
    body: str


def _leading_day(*, text: str) -> tuple[str, str] | None:
    found: list[tuple[int, int, int, str]] = []
    iso = _ISO_DAY.fullmatch(text)
    if iso is not None:
        found.append((int(iso.group(1)), int(iso.group(2)), int(iso.group(3)), iso.group(4)))
    month_first = _MONTH_FIRST_DAY.fullmatch(text)
    if month_first is not None:
        month = _MONTHS.index(month_first.group(1).lower()[:3]) + 1
        found.append((int(month_first.group(3)), month, int(month_first.group(2)), month_first.group(4)))
    day_first = _DAY_FIRST_DAY.fullmatch(text)
    if day_first is not None:
        month = _MONTHS.index(day_first.group(2).lower()[:3]) + 1
        found.append((int(day_first.group(3)), month, int(day_first.group(1)), day_first.group(4)))
    for year, month, day, rest in found:
        try:
            return date(year, month, day).isoformat(), rest.strip()
        except ValueError:
            continue
    return None


def _read_old_file(*, text: str, today: date) -> list[_OldEntry]:
    top_lines: list[str] = []
    sections: list[tuple[str, list[str], list[str]]] = []
    fence = ""
    for line in text.replace("\r\n", "\n").split("\n"):
        kept_lines = sections[-1][1] if sections else top_lines
        mark = _CODE_FENCE.match(line)
        if mark is not None:
            fence = "" if fence else mark.group(1)[0]
            kept_lines.append(line)
            continue
        heading = None if fence else _ENTRY_HEADING.fullmatch(line)
        if heading is not None:
            sections.append((heading.group(1).strip(), [], []))
            continue
        closing = None if fence or not sections else _CLOSING_STATUS.fullmatch(line)
        if closing is not None:
            closed_on = _leading_day(text=closing.group(1))
            sections[-1][2].append("" if closed_on is None else closed_on[0])
            # A status line that says more than the day stays in the text, so none of its words are lost.
            if closing.group(1) == "" or (closed_on is not None and closed_on[1] == ""):
                continue
        kept_lines.append(line)

    entries: list[_OldEntry] = []
    if any(line.strip() != "" and not line.lstrip().startswith("#") for line in top_lines):
        entries.append(_OldEntry(title=TOP_NOTES_TITLE, day=today.isoformat(), is_closed=False, closed_day="", body="\n".join(top_lines)))
    for heading_text, body_lines, closed_days in sections:
        dated = _leading_day(text=heading_text)
        entries.append(
            _OldEntry(
                title=heading_text if dated is None or dated[1] == "" else dated[1],
                day=today.isoformat() if dated is None else dated[0],
                is_closed=bool(closed_days),
                closed_day=closed_days[-1] if closed_days else "",
                body="\n".join(body_lines),
            )
        )
    return entries


def migrate_alerts_file(*, second_brain_root: Path, apply: bool, today: date) -> MigrationReport:
    old_path = second_brain_root.joinpath(STRAY_ALERTS_FILE)
    if not old_path.is_file():
        return MigrationReport(id=ALERTS_STEP_ID, pending=False, action="nothing", note="")
    try:
        entries = _read_old_file(text=old_path.read_bytes().decode("utf-8"), today=today)
    except UnicodeDecodeError:
        return MigrationReport(
            id=ALERTS_STEP_ID, pending=True, action="failed", note=f"""{STRAY_ALERTS_FILE} is not UTF-8 text, so it was left as it is."""
        )
    counted = f"""{len(entries)} {"entry" if len(entries) == 1 else "entries"}"""
    if not apply:
        return MigrationReport(
            id=ALERTS_STEP_ID, pending=True, action="converted",
            note=f"""{STRAY_ALERTS_FILE} holds {counted}. A run turns each into a file in {ALERTS_FOLDER}/ and keeps the original in {"/".join(ALERTS_BACKUP_PARTS)}/.""",
        )
    written = [
        write_new_alert(
            second_brain_root=second_brain_root, title=entry.title, day=entry.day, severity="medium",
            status="closed" if entry.is_closed else "open", closed=entry.closed_day, agent="", session="", action="", body=entry.body,
        )
        for entry in entries
    ]
    unreadable = [path.name for path in written if parse_alert(alert_id=path.stem, text=path.read_bytes().decode("utf-8")).problem_code != ""]
    if unreadable:
        for path in written:
            path.unlink()
        return MigrationReport(
            id=ALERTS_STEP_ID, pending=True, action="failed",
            note=f"""{STRAY_ALERTS_FILE} was left as it is, because {", ".join(unreadable)} did not read back as an alert.""",
        )
    backup_folder = second_brain_root.joinpath(*ALERTS_BACKUP_PARTS)
    backup_folder.mkdir(parents=True, exist_ok=True)
    stem, suffix = old_path.stem, old_path.suffix
    number = 1
    while backup_folder.joinpath(f"""{stem}{suffix}""" if number == 1 else f"""{stem}-{number}{suffix}""").exists():
        number += 1
    backup_path = backup_folder.joinpath(f"""{stem}{suffix}""" if number == 1 else f"""{stem}-{number}{suffix}""")
    old_path.replace(backup_path)
    kept_as = backup_path.relative_to(second_brain_root).as_posix()
    if not entries:
        return MigrationReport(id=ALERTS_STEP_ID, pending=True, action="converted", note=f"""{STRAY_ALERTS_FILE} held no entries. It is kept as {kept_as}.""")
    return MigrationReport(
        id=ALERTS_STEP_ID, pending=True, action="converted",
        note=f"""{counted} from {STRAY_ALERTS_FILE} {"is now a file" if len(entries) == 1 else "are now files"} in {ALERTS_FOLDER}/. The original is kept as {kept_as}.""",
    )
