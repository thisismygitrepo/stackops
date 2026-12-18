import json
import shutil
import subprocess
from pathlib import Path
from typing import cast

import pytest
from typer.testing import CliRunner

from stackops.scripts.python import agents
from stackops.scripts.python.agents_second_brain import get_app
from stackops.scripts.python.helpers.helpers_agents import agents_second_brain_migration_until_2027_12 as migration
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_bundle import read_bundled_files, text_hash
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_bundle_constants import BLOCK_BEGIN, BLOCK_END, OWN_HEADING
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_records import append_second_brain_update
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_root import resolve_second_brain_root


BUNDLED = read_bundled_files()
SECRETS = "guidelines/secrets.md"
OWN_PART = f"""\n{OWN_HEADING}\n* `./general-wikis/tools.md`: before using one of my tools.\n"""
EARLIER_TEXT = "# Context\n* An earlier shipped rule.\n"


def _run(brain: Path, *arguments: str) -> tuple[int, dict[str, object]]:
    result = CliRunner().invoke(get_app(), ["init", "--path", str(brain), "--json", *arguments])
    return result.exit_code, cast(dict[str, object], json.loads(result.stdout)) if result.stdout.strip() else {}


def _items(report: dict[str, object]) -> dict[str, dict[str, object]]:
    return {str(item["path"]): item for item in cast(list[dict[str, object]], report["items"])}


def _record(brain: Path) -> dict[str, object]:
    return cast(dict[str, object], json.loads(brain.joinpath(".stackops", "second-brain.json").read_text(encoding="utf-8")))


def _pretend_shipped_before(brain: Path, relative_path: str, earlier_text: str) -> None:
    record = _record(brain)
    cast(dict[str, str], record["files"])[relative_path] = text_hash(text=earlier_text)
    brain.joinpath(".stackops", "second-brain.json").write_text(json.dumps(record), encoding="utf-8")


def test_init_creates_the_files_the_marked_part_and_the_record(tmp_path: Path) -> None:
    brain = tmp_path.joinpath("brain")

    exit_code, report = _run(brain)

    assert exit_code == 0
    assert (report["exists"], report["applied"], report["installed_by"], report["update_available"]) == (False, True, None, False)
    assert report["layout"] == {"installed": 1, "current": 2}
    assert [(item["path"], item["state"], item["action"]) for item in cast(list[dict[str, object]], report["items"])] == [
        (path, "missing", "created") for path in ["AGENTS.md", *sorted(path for path in BUNDLED if path != "AGENTS.md")]
    ]
    assert brain.joinpath("AGENTS.md").read_text(encoding="utf-8") == f"""{BLOCK_BEGIN}\n{BUNDLED["AGENTS.md"]}{BLOCK_END}\n\n{OWN_HEADING}\n"""
    assert brain.joinpath(SECRETS).read_text(encoding="utf-8") == BUNDLED[SECRETS]
    assert _record(brain)["layout"] == 2
    assert _record(brain)["files"] == {path: text_hash(text=text) for path, text in BUNDLED.items()}

    exit_code, again = _run(brain)
    assert exit_code == 0
    assert (again["installed_by"], again["layout"], again["update_available"]) == (again["stackops"], {"installed": 2, "current": 2}, False)
    assert {item["action"] for item in cast(list[dict[str, object]], again["items"])} == {"unchanged"}


def test_check_reports_and_changes_nothing(tmp_path: Path) -> None:
    brain = tmp_path.joinpath("brain")

    exit_code, report = _run(brain, "--check")

    assert exit_code == 0
    assert (report["exists"], report["applied"], report["update_available"]) == (False, False, True)
    assert {item["state"] for item in cast(list[dict[str, object]], report["items"])} == {"missing"}
    assert not brain.exists()


def test_update_replaces_what_was_untouched_and_keeps_the_text_outside_the_markers(tmp_path: Path) -> None:
    brain = tmp_path.joinpath("brain")
    _run(brain)
    agents_path = brain.joinpath("AGENTS.md")
    agents_path.write_text(f"""{BLOCK_BEGIN}\n{EARLIER_TEXT}{BLOCK_END}\n{OWN_PART}""", encoding="utf-8")
    brain.joinpath(SECRETS).write_text(EARLIER_TEXT, encoding="utf-8")
    _pretend_shipped_before(brain, "AGENTS.md", EARLIER_TEXT)
    _pretend_shipped_before(brain, SECRETS, EARLIER_TEXT)

    _exit_code, check = _run(brain, "--check")
    assert (check["update_available"], _items(check)["AGENTS.md"]["state"], _items(check)[SECRETS]["state"]) == (True, "behind", "behind")

    exit_code, report = _run(brain)
    assert exit_code == 0
    assert (_items(report)["AGENTS.md"]["action"], _items(report)[SECRETS]["action"], report["update_available"]) == ("updated", "updated", False)
    assert agents_path.read_text(encoding="utf-8") == f"""{BLOCK_BEGIN}\n{BUNDLED["AGENTS.md"]}{BLOCK_END}\n{OWN_PART}"""
    assert brain.joinpath(SECRETS).read_text(encoding="utf-8") == BUNDLED[SECRETS]


def test_an_edited_file_is_kept_until_overwrite(tmp_path: Path) -> None:
    brain = tmp_path.joinpath("brain")
    _run(brain)
    brain.joinpath(SECRETS).write_text("my own secrets rules\n", encoding="utf-8")
    brain.joinpath("AGENTS.md").write_text(f"""{BLOCK_BEGIN}\nmy edit inside the part\n{BLOCK_END}\n{OWN_PART}""", encoding="utf-8")

    _exit_code, report = _run(brain)
    assert [(_items(report)[path]["state"], _items(report)[path]["action"]) for path in ("AGENTS.md", SECRETS)] == [("edited", "kept")] * 2
    assert report["update_available"] is False
    assert brain.joinpath(SECRETS).read_text(encoding="utf-8") == "my own secrets rules\n"

    _exit_code, overwritten = _run(brain, "--overwrite")
    assert [_items(overwritten)[path]["action"] for path in ("AGENTS.md", SECRETS)] == ["overwritten"] * 2
    assert brain.joinpath(SECRETS).read_text(encoding="utf-8") == BUNDLED[SECRETS]
    assert brain.joinpath("AGENTS.md").read_text(encoding="utf-8") == f"""{BLOCK_BEGIN}\n{BUNDLED["AGENTS.md"]}{BLOCK_END}\n{OWN_PART}"""


def test_when_both_sides_changed_the_shipped_text_is_written_beside(tmp_path: Path) -> None:
    brain = tmp_path.joinpath("brain")
    _run(brain)
    brain.joinpath(SECRETS).write_text("my own secrets rules\n", encoding="utf-8")
    _pretend_shipped_before(brain, SECRETS, EARLIER_TEXT)
    beside = brain.joinpath("guidelines", "secrets.stackops-new.md")

    _exit_code, check = _run(brain, "--check")
    assert (_items(check)[SECRETS]["state"], _items(check)[SECRETS]["action"], check["update_available"], beside.exists()) == ("conflict", "offered", True, False)

    _exit_code, report = _run(brain)
    assert (_items(report)[SECRETS]["action"], _items(report)[SECRETS]["beside"]) == ("offered", "guidelines/secrets.stackops-new.md")
    assert "guidelines/secrets.stackops-new.md" in str(_items(report)[SECRETS]["note"])
    assert (brain.joinpath(SECRETS).read_text(encoding="utf-8"), beside.read_text(encoding="utf-8")) == ("my own secrets rules\n", BUNDLED[SECRETS])

    _exit_code, again = _run(brain)
    assert (_items(again)[SECRETS]["state"], _items(again)[SECRETS]["action"], _items(again)[SECRETS]["beside"], again["update_available"]) == (
        "edited", "kept", "guidelines/secrets.stackops-new.md", False,
    )

    _exit_code, overwritten = _run(brain, "--overwrite")
    assert (_items(overwritten)[SECRETS]["action"], _items(overwritten)[SECRETS]["beside"], beside.exists()) == ("overwritten", None, False)


def test_an_unmarked_file_gets_the_markers_around_a_known_earlier_text(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(migration.KNOWN_EARLIER_TEXTS, "AGENTS.md", ((2, text_hash(text=EARLIER_TEXT)),))
    brain = tmp_path.joinpath("brain")
    brain.mkdir()
    brain.joinpath("AGENTS.md").write_text(f"""{EARLIER_TEXT}{OWN_PART}""", encoding="utf-8")

    _exit_code, report = _run(brain)

    assert (_items(report)["AGENTS.md"]["state"], _items(report)["AGENTS.md"]["action"], _items(report)["AGENTS.md"]["note"]) == ("unmarked", "adopted", "")
    assert brain.joinpath("AGENTS.md").read_text(encoding="utf-8") == f"""{BLOCK_BEGIN}\n{BUNDLED["AGENTS.md"]}{BLOCK_END}\n{OWN_PART}"""


def test_an_unmarked_file_of_the_persons_own_keeps_all_its_text_below_the_part(tmp_path: Path) -> None:
    brain = tmp_path.joinpath("brain")
    brain.mkdir()
    brain.joinpath("AGENTS.md").write_text("# My rules\n* Mine.\n", encoding="utf-8")

    _exit_code, report = _run(brain)

    assert (_items(report)["AGENTS.md"]["action"], _items(report)["AGENTS.md"]["note"] != "") == ("added", True)
    assert brain.joinpath("AGENTS.md").read_text(encoding="utf-8") == (
        f"""{BLOCK_BEGIN}\n{BUNDLED["AGENTS.md"]}{BLOCK_END}\n\n# My rules\n* Mine.\n\n{OWN_HEADING}\n"""
    )


def test_damaged_markers_are_refused_and_the_rest_is_still_installed(tmp_path: Path) -> None:
    brain = tmp_path.joinpath("brain")
    brain.mkdir()
    damaged = f"""{BLOCK_BEGIN}\nno end marker\n{OWN_PART}"""
    brain.joinpath("AGENTS.md").write_text(damaged, encoding="utf-8")

    exit_code, report = _run(brain)

    assert exit_code == 1
    assert (_items(report)["AGENTS.md"]["state"], _items(report)["AGENTS.md"]["action"]) == ("damaged", "refused")
    assert brain.joinpath("AGENTS.md").read_text(encoding="utf-8") == damaged
    assert brain.joinpath(SECRETS).read_text(encoding="utf-8") == BUNDLED[SECRETS]
    assert "AGENTS.md" not in cast(dict[str, str], _record(brain)["files"])


def test_a_record_of_another_shape_is_an_error_and_stays(tmp_path: Path) -> None:
    brain = tmp_path.joinpath("brain")
    brain.joinpath(".stackops").mkdir(parents=True)
    brain.joinpath(".stackops", "second-brain.json").write_text('{"layout": "two"}', encoding="utf-8")

    result = CliRunner().invoke(get_app(), ["init", "--path", str(brain)])

    assert result.exit_code == 1
    assert "second-brain.json" in result.output
    assert brain.joinpath(".stackops", "second-brain.json").read_text(encoding="utf-8") == '{"layout": "two"}'
    assert not brain.joinpath("AGENTS.md").exists()


def test_the_folder_comes_from_the_option_then_the_variable_then_the_usual_place(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    monkeypatch.delenv("STACKOPS_SECOND_BRAIN", raising=False)
    assert resolve_second_brain_root(path=None) == tmp_path.joinpath("code", "agents", "second-brain")
    monkeypatch.setenv("STACKOPS_SECOND_BRAIN", str(tmp_path.joinpath("named")))
    assert resolve_second_brain_root(path=None) == tmp_path.joinpath("named")
    assert resolve_second_brain_root(path=tmp_path.joinpath("given", "..", "given")) == tmp_path.joinpath("given")

    result = CliRunner().invoke(get_app(), ["init", "--json"])
    assert result.exit_code == 0
    assert json.loads(result.stdout)["root"] == str(tmp_path.joinpath("named"))
    assert tmp_path.joinpath("named", "AGENTS.md").is_file()


def test_status_reports_the_instructions_and_the_alerts(tmp_path: Path) -> None:
    if shutil.which("git") is None:
        pytest.skip("git is not installed")
    brain = tmp_path.joinpath("brain")
    _run(brain)
    subprocess.run(["git", "init", "--quiet", str(brain)], check=True)
    runner = CliRunner()
    added = runner.invoke(get_app(), ["alert", "add", "Token shown in a log", "--severity", "high", "--body-file", "-", "--date", "2027-01-05", "--path", str(brain)], input="What happened.\n")
    assert (added.exit_code, added.stdout.strip()) == (0, "alerts/2027-01-05-token-shown-in-a-log.md")
    brain.joinpath("ALERTS.md").write_text("## 2027-01-06 - Written the old way\n\nText.\n", encoding="utf-8")

    status = json.loads(runner.invoke(get_app(), ["status", "--json", "--path", str(brain)]).stdout)

    assert status["alerts"] == {"open": 1, "closed": 0, "unreadable": 0, "stray": True}
    assert "root" not in status["instructions"]
    assert (status["instructions"]["update_available"], status["instructions"]["migrations"][0]["pending"]) == (True, True)
    listed = json.loads(runner.invoke(get_app(), ["alert", "list", "--json", "--path", str(brain)]).stdout)
    assert (listed["stray"], [alert["id"] for alert in listed["alerts"]], "body" in listed["alerts"][0]) == (True, ["2027-01-05-token-shown-in-a-log"], False)
    assert runner.invoke(get_app(), ["alert", "close", "2027-01-05-token-shown-in-a-log", "--date", "2027-02-01", "--path", str(brain)]).exit_code == 0
    assert runner.invoke(get_app(), ["alert", "close", "2027-01-05-token-shown-in-a-log", "--path", str(brain)]).exit_code == 1
    assert json.loads(runner.invoke(get_app(), ["alert", "list", "--json", "--path", str(brain)]).stdout)["alerts"] == []


def test_append_stores_one_name_for_an_agent_and_ends_rows_with_a_line_feed(tmp_path: Path) -> None:
    update_path = tmp_path.joinpath("update.csv")
    for label in ("Claude Code (Opus 5.5)", "Codex/root", "codex:/root/review", " second-brain "):
        append_second_brain_update(update_path=update_path, fields=[label, "session-1", "topic", "did, this", "2027-01-05"])

    assert update_path.read_bytes().decode("utf-8") == (
        "agent,session-id,topic,actionsTaken,date\n"
        'claude,session-1,topic,"did, this",2027-01-05\n'
        'codex,session-1,topic,"did, this",2027-01-05\n'
        'codex,session-1,topic,"did, this",2027-01-05\n'
        'second-brain,session-1,topic,"did, this",2027-01-05\n'
    )


def test_help_exposes_the_aliases_and_the_options() -> None:
    result = CliRunner().invoke(agents.get_app(), ["second-brain", "init", "--help"], terminal_width=120)
    alias_result = CliRunner().invoke(agents.get_app(), ["second-brain", "i", "--help"], terminal_width=120)
    alert_result = CliRunner().invoke(agents.get_app(), ["second-brain", "A", "--help"], terminal_width=120)

    assert (result.exit_code, alias_result.exit_code, alert_result.exit_code) == (0, 0, 0), result.output + alias_result.output + alert_result.output
    for option in ("--overwrite", "--check", "--path", "--json"):
        assert option in result.output and option in alias_result.output
    for command in ("add", "close", "list"):
        assert command in alert_result.output
