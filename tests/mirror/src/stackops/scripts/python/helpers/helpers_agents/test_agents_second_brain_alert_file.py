import json
from dataclasses import asdict
from pathlib import Path
from typing import TypedDict, cast

import pytest

from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_file import (
    CloseRefusal,
    ClosedAlertText,
    close_alert_text,
    compose_alert_text,
    order_alerts,
    parse_alert,
)
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_store import close_alert_file, read_alerts, write_new_alert


class CloseCases(TypedDict):
    day: str
    cases: list[str]
    refused: list[str]


class InlineCase(TypedDict):
    id: str
    about: str
    text: str
    fields: dict[str, object]


class Expected(TypedDict):
    samples: dict[str, dict[str, object]]
    inline: list[InlineCase]
    order: list[str]
    close: CloseCases


SAMPLES = Path(__file__).parent.joinpath("alert_samples")
EXPECTED = cast(Expected, json.loads(SAMPLES.joinpath("expected.json").read_text(encoding="utf-8")))
SAMPLE_NAMES = sorted(path.name for path in SAMPLES.glob("*.md"))


def _sample_text(name: str) -> str:
    return SAMPLES.joinpath(name).read_bytes().decode("utf-8")


def test_every_sample_file_has_an_expectation() -> None:
    assert SAMPLE_NAMES == sorted(EXPECTED["samples"])


@pytest.mark.parametrize("name", SAMPLE_NAMES)
def test_sample_reads_as_expected(name: str) -> None:
    alert = parse_alert(alert_id=name.removesuffix(".md"), text=_sample_text(name))
    found = asdict(alert)

    assert found.pop("id") == name.removesuffix(".md")
    assert found.pop("path") == f"""alerts/{name}"""
    assert (found.pop("problem") == "") == (alert.problem_code == "")
    assert found == EXPECTED["samples"][name]


@pytest.mark.parametrize("case", EXPECTED["inline"], ids=[case["id"] for case in EXPECTED["inline"]])
def test_inline_case_reads_as_expected(case: InlineCase) -> None:
    found = asdict(parse_alert(alert_id=case["id"], text=case["text"]))

    assert (found.pop("id"), found.pop("path")) == (case["id"], f"""alerts/{case["id"]}.md""")
    assert (found.pop("problem") == "") == (case["fields"]["problem_code"] == "")
    assert found == case["fields"]


@pytest.mark.parametrize("name", SAMPLE_NAMES)
def test_sample_reads_the_same_with_crlf_line_ends(name: str) -> None:
    alert_id = name.removesuffix(".md")

    assert parse_alert(alert_id=alert_id, text=_sample_text(name).replace("\n", "\r\n")) == parse_alert(alert_id=alert_id, text=_sample_text(name))


def test_samples_come_in_list_order() -> None:
    alerts = [parse_alert(alert_id=name.removesuffix(".md"), text=_sample_text(name)) for name in reversed(SAMPLE_NAMES)]

    assert [alert.id for alert in order_alerts(alerts=alerts)] == EXPECTED["order"]


@pytest.mark.parametrize("name", EXPECTED["close"]["cases"])
@pytest.mark.parametrize("line_end", ["\n", "\r\n"])
def test_closing_changes_only_the_two_header_lines(name: str, line_end: str) -> None:
    closed = close_alert_text(alert_id=name.removesuffix(".md"), text=_sample_text(name).replace("\n", line_end), day=EXPECTED["close"]["day"])

    assert isinstance(closed, ClosedAlertText)
    assert closed.text == SAMPLES.joinpath("closed", name).read_bytes().decode("utf-8").replace("\n", line_end)


@pytest.mark.parametrize("name", EXPECTED["close"]["refused"])
def test_closing_refuses_a_closed_or_unreadable_file(name: str) -> None:
    assert isinstance(close_alert_text(alert_id=name.removesuffix(".md"), text=_sample_text(name), day=EXPECTED["close"]["day"]), CloseRefusal)


def test_a_new_alert_is_written_in_the_fixed_shape_and_reads_back() -> None:
    text = compose_alert_text(
        title='Backup key: copied into a "chat"', day="2027-01-10", severity="high", status="open", closed="", agent="claude",
        session="0f2a7c1e", action="Rotate key #2.", body="\n\nFirst line.\r\n\r\nSecond line.\n\n",
    )

    assert text == (
        '---\ntitle: "Backup key: copied into a \\"chat\\""\ndate: 2027-01-10\nseverity: high\nstatus: open\nclosed:\nagent: claude\n'
        'session: 0f2a7c1e\naction: "Rotate key #2."\n---\n\nFirst line.\n\nSecond line.\n'
    )
    alert = parse_alert(alert_id="2027-01-10-backup-key", text=text)
    assert (alert.title, alert.action, alert.body, alert.problem_code) == ('Backup key: copied into a "chat"', "Rotate key #2.", "First line.\n\nSecond line.", "")


def test_new_alerts_get_a_slug_and_a_free_name_and_close_in_place(tmp_path: Path) -> None:
    paths = [
        write_new_alert(
            second_brain_root=tmp_path, title="Token shown: in a Build log!", day="2027-01-05", severity="medium", status="open", closed="",
            agent="", session="", action="", body="What happened.",
        )
        for _ in range(2)
    ]

    assert [path.relative_to(tmp_path).as_posix() for path in paths] == [
        "alerts/2027-01-05-token-shown-in-a-build-log.md",
        "alerts/2027-01-05-token-shown-in-a-build-log-2.md",
    ]
    closed_path = close_alert_file(second_brain_root=tmp_path, alert_id="2027-01-05-token-shown-in-a-build-log", day="2027-02-01")
    assert closed_path == paths[0]
    assert isinstance(close_alert_file(second_brain_root=tmp_path, alert_id="2027-01-05-token-shown-in-a-build-log", day="2027-02-01"), CloseRefusal)
    assert isinstance(close_alert_file(second_brain_root=tmp_path, alert_id="../outside", day="2027-02-01"), CloseRefusal)
    tmp_path.joinpath("alerts", "broken.md").write_bytes(b"\xff\xfe not text")
    listed = read_alerts(second_brain_root=tmp_path)
    assert [(alert.id, alert.open, alert.status) for alert in listed] == [
        ("broken", True, ""),
        ("2027-01-05-token-shown-in-a-build-log-2", True, "open"),
        ("2027-01-05-token-shown-in-a-build-log", False, "closed"),
    ]
    assert listed[2].closed == "2027-02-01"


def test_a_long_title_is_cut_at_a_word_and_an_apostrophe_is_dropped(tmp_path: Path) -> None:
    titles = [
        "second-brain app access token shown in an agent's tool output",
        "A report that went to the wrong shared folder of another team by mistake",
        "Supercalifragilisticexpialidociousandthenquiteafewmorelettersafterthatword",
    ]
    names = [
        write_new_alert(
            second_brain_root=tmp_path, title=title, day="2027-01-05", severity="medium", status="open", closed="",
            agent="", session="", action="", body="What happened.",
        ).name
        for title in titles
    ]

    assert names == [
        "2027-01-05-second-brain-app-access-token-shown-in-an-agents-tool-output.md",
        "2027-01-05-a-report-that-went-to-the-wrong-shared-folder-of-another.md",
        "2027-01-05-supercalifragilisticexpialidociousandthenquiteafewmoreletter.md",
    ]
