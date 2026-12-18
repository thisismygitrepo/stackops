from datetime import date
from pathlib import Path

from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_store import read_alerts
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_migration_until_2027_12 import migrate_alerts_file


RUN_DAY = date(2027, 1, 20)
EM_DASH = chr(0x2014)
OLD_FILE = f"""# Security alerts

A note that stands above every entry.

## December 9, 2026 {EM_DASH} Sign-in name shown on a shared screen

The name was visible, the password stayed masked.

## 14 December 2026, archive password in an old message

A message from last year holds the password of an archive.

Status: closed 2026-12-15

## 2026-12-16 - One-time code stored in a data field

A code typed by a security key ended up in a field.

```
## this heading is inside a code block
Status: closed
```

**Status:** resolved, the entry was corrected by its owner

## A heading without a date

Text of the undated entry.
"""


def test_nothing_happens_without_the_old_file(tmp_path: Path) -> None:
    report = migrate_alerts_file(second_brain_root=tmp_path, apply=True, today=RUN_DAY)

    assert (report.pending, report.action, report.note) == (False, "nothing", "")
    assert not tmp_path.joinpath("alerts").exists()


def test_a_check_counts_the_entries_and_changes_nothing(tmp_path: Path) -> None:
    tmp_path.joinpath("ALERTS.md").write_text(OLD_FILE, encoding="utf-8")

    report = migrate_alerts_file(second_brain_root=tmp_path, apply=False, today=RUN_DAY)

    assert (report.pending, report.action) == (True, "converted")
    assert "5 entries" in report.note
    assert tmp_path.joinpath("ALERTS.md").read_text(encoding="utf-8") == OLD_FILE
    assert not tmp_path.joinpath("alerts").exists()


def test_every_entry_becomes_a_file_and_the_original_is_kept_aside(tmp_path: Path) -> None:
    tmp_path.joinpath("ALERTS.md").write_text(OLD_FILE.replace("\n", "\r\n"), encoding="utf-8", newline="")
    tmp_path.joinpath(".ai", "stackops").mkdir(parents=True)
    tmp_path.joinpath(".ai", "stackops", "ALERTS.md").write_text("an earlier copy", encoding="utf-8")

    report = migrate_alerts_file(second_brain_root=tmp_path, apply=True, today=RUN_DAY)

    assert (report.pending, report.action) == (True, "converted")
    assert ".ai/stackops/ALERTS-2.md" in report.note
    assert not tmp_path.joinpath("ALERTS.md").exists()
    assert tmp_path.joinpath(".ai", "stackops", "ALERTS-2.md").read_bytes().decode("utf-8") == OLD_FILE.replace("\n", "\r\n")
    alerts = {alert.id: alert for alert in read_alerts(second_brain_root=tmp_path)}
    assert [(alert.id, alert.title, alert.date, alert.status, alert.closed, alert.severity, alert.problem_code) for alert in alerts.values()] == [
        ("2027-01-20-a-heading-without-a-date", "A heading without a date", "2027-01-20", "open", "", "medium", ""),
        ("2027-01-20-notes-at-the-top-of-alerts-md", "Notes at the top of ALERTS.md", "2027-01-20", "open", "", "medium", ""),
        ("2026-12-09-sign-in-name-shown-on-a-shared-screen", "Sign-in name shown on a shared screen", "2026-12-09", "open", "", "medium", ""),
        ("2026-12-16-one-time-code-stored-in-a-data-field", "One-time code stored in a data field", "2026-12-16", "closed", "", "medium", ""),
        ("2026-12-14-archive-password-in-an-old-message", "archive password in an old message", "2026-12-14", "closed", "2026-12-15", "medium", ""),
    ]
    assert alerts["2026-12-14-archive-password-in-an-old-message"].body == "A message from last year holds the password of an archive."
    assert alerts["2026-12-16-one-time-code-stored-in-a-data-field"].body == (
        "A code typed by a security key ended up in a field.\n\n```\n## this heading is inside a code block\nStatus: closed\n```\n\n"
        "**Status:** resolved, the entry was corrected by its owner"
    )
    assert alerts["2027-01-20-notes-at-the-top-of-alerts-md"].body == "# Security alerts\n\nA note that stands above every entry."
    assert alerts["2027-01-20-a-heading-without-a-date"].body == "Text of the undated entry."
