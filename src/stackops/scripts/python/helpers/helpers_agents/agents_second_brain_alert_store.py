from dataclasses import dataclass
from pathlib import Path

from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_constants import (
    ALERT_SEVERITY,
    ALERT_STATUS,
    ALERTS_FOLDER,
    EMPTY_SLUG,
    SLUG_BREAK_PATTERN,
    SLUG_DROPPED_PATTERN,
    SLUG_LENGTH,
    STRAY_ALERTS_FILE,
)
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_file import (
    Alert,
    CloseRefusal,
    ClosedAlertText,
    close_alert_text,
    compose_alert_text,
    order_alerts,
    parse_alert,
)


@dataclass(frozen=True, slots=True)
class AlertCounts:
    open: int
    closed: int
    unreadable: int
    stray: bool


def read_alerts(*, second_brain_root: Path) -> list[Alert]:
    folder = second_brain_root.joinpath(ALERTS_FOLDER)
    if not folder.is_dir():
        return []
    # A file that is not UTF-8 must still show as an alert, so undecodable bytes are replaced here and nowhere else.
    alerts = [
        parse_alert(alert_id=path.stem, text=path.read_bytes().decode("utf-8", errors="replace"))
        for path in folder.glob("*.md")
        if path.is_file()
    ]
    return order_alerts(alerts=alerts)


def count_alerts(*, second_brain_root: Path) -> AlertCounts:
    alerts = read_alerts(second_brain_root=second_brain_root)
    return AlertCounts(
        open=sum(alert.open for alert in alerts),
        closed=sum(not alert.open for alert in alerts),
        unreadable=sum(alert.problem_code != "" for alert in alerts),
        stray=second_brain_root.joinpath(STRAY_ALERTS_FILE).is_file(),
    )


def write_new_alert(
    *,
    second_brain_root: Path,
    title: str,
    day: str,
    severity: ALERT_SEVERITY,
    status: ALERT_STATUS,
    closed: str,
    agent: str,
    session: str,
    action: str,
    body: str,
) -> Path:
    folder = second_brain_root.joinpath(ALERTS_FOLDER)
    folder.mkdir(parents=True, exist_ok=True)
    slug = SLUG_BREAK_PATTERN.sub("-", SLUG_DROPPED_PATTERN.sub("", title.lower())).strip("-")
    if len(slug) > SLUG_LENGTH:
        slug = slug[: SLUG_LENGTH + 1].rpartition("-")[0] or slug[:SLUG_LENGTH]
    slug = slug.strip("-") or EMPTY_SLUG
    text = compose_alert_text(
        title=title, day=day, severity=severity, status=status, closed=closed, agent=agent, session=session, action=action, body=body
    )
    number = 1
    while True:
        alert_path = folder.joinpath(f"""{day}-{slug}.md""" if number == 1 else f"""{day}-{slug}-{number}.md""")
        try:
            with alert_path.open("x", encoding="utf-8", newline="") as alert_file:
                alert_file.write(text)
        except FileExistsError:
            number += 1
            continue
        return alert_path


def close_alert_file(*, second_brain_root: Path, alert_id: str, day: str) -> Path | CloseRefusal:
    alert_path = second_brain_root.joinpath(ALERTS_FOLDER, f"""{alert_id}.md""")
    if alert_id != Path(alert_id).name or not alert_path.is_file():
        open_ids = [alert.id for alert in read_alerts(second_brain_root=second_brain_root) if alert.open]
        listed = ", ".join(open_ids) if open_ids else "none"
        return CloseRefusal(message=f"""No alert has the id {alert_id}. Open alerts: {listed}.""")
    try:
        text = alert_path.read_bytes().decode("utf-8")
    except UnicodeDecodeError:
        return CloseRefusal(message=f"""{ALERTS_FOLDER}/{alert_id}.md is not UTF-8 text, so it cannot be closed before it is repaired.""")
    closed = close_alert_text(alert_id=alert_id, text=text, day=day)
    match closed:
        case CloseRefusal():
            return closed
        case ClosedAlertText():
            alert_path.write_bytes(closed.text.encode("utf-8"))
            return alert_path
