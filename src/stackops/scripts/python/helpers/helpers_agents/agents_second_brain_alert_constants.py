import re
from typing import Final, Literal


ALERTS_FOLDER: Final[str] = "alerts"
STRAY_ALERTS_FILE: Final[str] = "ALERTS.md"
HEADER_FENCE: Final[str] = "---"

type ALERT_SEVERITY = Literal["low", "medium", "high"]
type ALERT_STATUS = Literal["open", "closed"]
type ALERT_PROBLEM = Literal[
    "no-header",
    "unclosed-header",
    "bad-line",
    "unknown-key",
    "duplicate-key",
    "bad-quote",
    "bad-title",
    "bad-date",
    "bad-severity",
    "bad-status",
    "bad-closed",
]

ALERT_KEYS: Final[tuple[str, ...]] = ("title", "date", "severity", "status", "closed", "agent", "session", "action")
ALERT_SEVERITIES: Final[tuple[ALERT_SEVERITY, ...]] = ("low", "medium", "high")
ALERT_STATUSES: Final[tuple[ALERT_STATUS, ...]] = ("open", "closed")
DEFAULT_ALERT_SEVERITY: Final[ALERT_SEVERITY] = "medium"

HEADER_LINE_PATTERN: Final[re.Pattern[str]] = re.compile(r"([a-z]+):(?:[ \t]+(.*))?")
DAY_PATTERN: Final[re.Pattern[str]] = re.compile(r"\d{4}-\d{2}-\d{2}")
BARE_VALUE_PATTERN: Final[re.Pattern[str]] = re.compile(r"""[A-Za-z0-9][^:#"\\]*""")
SLUG_BREAK_PATTERN: Final[re.Pattern[str]] = re.compile(r"[^a-z0-9]+")
SLUG_DROPPED_PATTERN: Final[re.Pattern[str]] = re.compile("['" + chr(0x2019) + "]")
SLUG_LENGTH: Final[int] = 60
EMPTY_SLUG: Final[str] = "alert"

ALERT_PROBLEM_SENTENCES: Final[dict[ALERT_PROBLEM, str]] = {
    "no-header": "The file does not start with a --- line, so it has no header.",
    "unclosed-header": "The header has no closing --- line.",
    "bad-line": "A line of the header is not written as key: value.",
    "unknown-key": "The header holds a key that an alert does not have.",
    "duplicate-key": "The header holds a key twice.",
    "bad-quote": "A value of the header starts with a quote but is not a JSON string.",
    "bad-title": "The header has no title.",
    "bad-date": "The date is missing or is not written as YYYY-MM-DD.",
    "bad-severity": "The severity is not low, medium or high.",
    "bad-status": "The status is missing or is neither open nor closed.",
    "bad-closed": "The closed date is not written as YYYY-MM-DD.",
}
