import json
import unicodedata
from dataclasses import dataclass
from datetime import date
from typing import Literal

from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_constants import (
    ALERT_KEYS,
    ALERT_PROBLEM,
    ALERT_PROBLEM_SENTENCES,
    ALERT_SEVERITIES,
    ALERT_SEVERITY,
    ALERT_STATUS,
    ALERT_STATUSES,
    ALERTS_FOLDER,
    BARE_VALUE_PATTERN,
    DAY_PATTERN,
    DEFAULT_ALERT_SEVERITY,
    HEADER_FENCE,
    HEADER_LINE_PATTERN,
)


@dataclass(frozen=True, slots=True)
class Alert:
    id: str
    path: str
    title: str
    date: str
    severity: ALERT_SEVERITY | Literal[""]
    status: ALERT_STATUS | Literal[""]
    closed: str
    agent: str
    session: str
    action: str
    open: bool
    problem: str
    problem_code: ALERT_PROBLEM | Literal[""]
    body: str


@dataclass(frozen=True, slots=True)
class ClosedAlertText:
    text: str


@dataclass(frozen=True, slots=True)
class CloseRefusal:
    message: str


def is_real_day(*, text: str) -> bool:
    if DAY_PATTERN.fullmatch(text) is None:
        return False
    try:
        date.fromisoformat(text)
    except ValueError:
        return False
    return True


def _unreadable(*, alert_id: str, code: ALERT_PROBLEM) -> Alert:
    return Alert(
        id=alert_id, path=f"""{ALERTS_FOLDER}/{alert_id}.md""", title=alert_id, date="", severity="", status="", closed="",
        agent="", session="", action="", open=True, problem=ALERT_PROBLEM_SENTENCES[code], problem_code=code, body="",
    )


def parse_alert(*, alert_id: str, text: str) -> Alert:
    lines = text.replace("\r\n", "\n").split("\n")
    if lines[0] != HEADER_FENCE:
        return _unreadable(alert_id=alert_id, code="no-header")
    if HEADER_FENCE not in lines[1:]:
        return _unreadable(alert_id=alert_id, code="unclosed-header")
    closing = lines.index(HEADER_FENCE, 1)
    values: dict[str, str] = {}
    for line in lines[1:closing]:
        matched = HEADER_LINE_PATTERN.fullmatch(line)
        if matched is None:
            return _unreadable(alert_id=alert_id, code="bad-line")
        key = matched.group(1)
        value = (matched.group(2) or "").strip()
        if key not in ALERT_KEYS:
            return _unreadable(alert_id=alert_id, code="unknown-key")
        if key in values:
            return _unreadable(alert_id=alert_id, code="duplicate-key")
        if value.startswith('"'):
            try:
                decoded: object = json.loads(value)
            except ValueError:
                return _unreadable(alert_id=alert_id, code="bad-quote")
            if not isinstance(decoded, str):
                return _unreadable(alert_id=alert_id, code="bad-quote")
            value = decoded
        values[key] = value

    problems: list[ALERT_PROBLEM] = []
    title = values.get("title", "")
    if title.strip() == "":
        problems.append("bad-title")
        title = alert_id
    day = values.get("date", "")
    if not is_real_day(text=day):
        problems.append("bad-date")
        day = ""
    severity_text = values.get("severity", "") or DEFAULT_ALERT_SEVERITY
    severity: ALERT_SEVERITY | Literal[""] = ""
    for known_severity in ALERT_SEVERITIES:
        if known_severity == severity_text:
            severity = known_severity
    if severity == "":
        problems.append("bad-severity")
    status_text = values.get("status", "")
    status: ALERT_STATUS | Literal[""] = ""
    for known_status in ALERT_STATUSES:
        if known_status == status_text:
            status = known_status
    if status == "":
        problems.append("bad-status")
    closed = values.get("closed", "")
    if closed != "" and not is_real_day(text=closed):
        problems.append("bad-closed")
        closed = ""

    body_lines = lines[closing + 1 :]
    while body_lines and body_lines[0].strip() == "":
        body_lines.pop(0)
    while body_lines and body_lines[-1].strip() == "":
        body_lines.pop()
    code: ALERT_PROBLEM | Literal[""] = problems[0] if problems else ""
    return Alert(
        id=alert_id, path=f"""{ALERTS_FOLDER}/{alert_id}.md""", title=title, date=day, severity=severity, status=status, closed=closed,
        agent=values.get("agent", ""), session=values.get("session", ""), action=values.get("action", ""),
        open=True if problems else status == "open", problem="" if code == "" else ALERT_PROBLEM_SENTENCES[code], problem_code=code,
        body="\n".join(body_lines),
    )


def order_alerts(*, alerts: list[Alert]) -> list[Alert]:
    by_id = sorted(alerts, key=lambda alert: alert.id)
    unreadable = [alert for alert in by_id if alert.problem_code != ""]
    readable = sorted((alert for alert in by_id if alert.problem_code == ""), key=lambda alert: alert.date, reverse=True)
    return [*unreadable, *(alert for alert in readable if alert.open), *(alert for alert in readable if not alert.open)]


def close_alert_text(*, alert_id: str, text: str, day: str) -> ClosedAlertText | CloseRefusal:
    alert = parse_alert(alert_id=alert_id, text=text)
    if alert.problem_code != "":
        return CloseRefusal(message=f"""{alert.path} cannot be closed before it is repaired. {alert.problem}""")
    if alert.status == "closed":
        return CloseRefusal(message=f"""{alert.path} is closed already.""")
    lines = text.split("\n")
    closing = next(index for index, line in enumerate(lines) if index > 0 and line.removesuffix("\r") == HEADER_FENCE)
    has_closed_line = any(line.startswith("closed:") for line in lines[1:closing])
    closed_lines = [lines[0]]
    for line in lines[1:closing]:
        ending = "\r" if line.endswith("\r") else ""
        if line.startswith("status:"):
            closed_lines.append(f"""status: closed{ending}""")
            if not has_closed_line:
                closed_lines.append(f"""closed: {day}{ending}""")
        elif line.startswith("closed:"):
            closed_lines.append(f"""closed: {day}{ending}""")
        else:
            closed_lines.append(line)
    return ClosedAlertText(text="\n".join([*closed_lines, *lines[closing:]]))


def compose_alert_text(
    *, title: str, day: str, severity: ALERT_SEVERITY, status: ALERT_STATUS, closed: str, agent: str, session: str, action: str, body: str
) -> str:
    values = {"title": title, "date": day, "severity": severity, "status": status, "closed": closed, "agent": agent, "session": session, "action": action}
    header_lines: list[str] = []
    for key, value in values.items():
        is_bare = BARE_VALUE_PATTERN.fullmatch(value) is not None and not value.endswith(" ") and all(unicodedata.category(character) != "Cc" for character in value)
        written = value if is_bare else json.dumps(value, ensure_ascii=False)
        header_lines.append(f"""{key}:""" if value == "" else f"""{key}: {written}""")
    body_lines = body.replace("\r\n", "\n").split("\n")
    while body_lines and body_lines[0].strip() == "":
        body_lines.pop(0)
    while body_lines and body_lines[-1].strip() == "":
        body_lines.pop()
    header = "\n".join([HEADER_FENCE, *header_lines, HEADER_FENCE])
    return f"""{header}\n""" if not body_lines else f"""{header}\n\n{"\n".join(body_lines)}\n"""
