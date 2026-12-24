"""Another program changes the vault between a command's read and its write."""

import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from typer.testing import CliRunner

from stackops.scripts.python.helpers.helpers_devops import cli_config_secrets, cli_config_secrets_add, cli_config_secrets_rotate
from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_actions import add_secrets_entry, subset_secrets_file
from stackops.secrets.lock import lock_secrets_file


def _login(name: str) -> dict[str, object]:
    return {"name": name, "secrets": [{"name": "c", "keyValues": {"API_KEY": f"{name}-old"}}]}


def _write(path: Path, *names: str) -> None:
    path.write_text(json.dumps({"version": "0.5", "entries": [_login(name) for name in names]}), encoding="utf-8")


def _values(path: Path) -> dict[str, str]:
    return {entry["name"]: entry["secrets"][0]["keyValues"]["API_KEY"] for entry in json.loads(path.read_text(encoding="utf-8"))["entries"]}


def _rotate_b_while(monkeypatch: pytest.MonkeyPatch, path: Path, *names_by_then: str) -> int:
    def answer(input_path: str) -> dict[str, object]:
        _ = input_path
        _write(path, *names_by_then)
        return {"API_KEY": "b-new"}

    monkeypatch.setattr(cli_config_secrets_rotate, "_read_input_replacements", answer)
    return CliRunner().invoke(cli_config_secrets.get_app(), ["rotate", "-p", str(path), "-n", "b", "--input", "given"]).exit_code


@pytest.mark.parametrize(
    ("names_by_then", "expected"),
    (
        (("b", "c"), {"b": "b-new", "c": "c-old"}),
        (("new", "a", "b", "c"), {"new": "new-old", "a": "a-old", "b": "b-new", "c": "c-old"}),
    ),
)
def test_rotate_follows_the_login_when_its_place_moves(
    names_by_then: tuple[str, ...], expected: dict[str, str], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = tmp_path / "secrets.json"
    _write(path, "a", "b", "c")

    assert _rotate_b_while(monkeypatch, path, *names_by_then) == 0
    assert _values(path) == expected


def test_rotate_refuses_when_the_login_is_gone(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    path = tmp_path / "secrets.json"
    _write(path, "a", "b", "c")

    assert _rotate_b_while(monkeypatch, path, "a", "c") == 1
    assert _values(path) == {"a": "a-old", "c": "c-old"}


def test_rotate_keeps_the_interval_and_owner(tmp_path: Path) -> None:
    path = tmp_path / "secrets.json"
    entry = {"name": "b", "secrets": [{"name": "c", "keyValues": {"API_KEY": "old"}, "rotation": {"lastRotated": "2020-01-01", "rotateEveryDays": 90, "owner": "me"}}]}
    path.write_text(json.dumps({"version": "0.5", "entries": [entry]}), encoding="utf-8")

    result = CliRunner().invoke(cli_config_secrets.get_app(), ["rotate", "-p", str(path), "-n", "b", "--input", "-", "--json"], input='{"API_KEY": "new"}')

    assert result.exit_code == 0, result.output
    secret = json.loads(path.read_text(encoding="utf-8"))["entries"][0]["secrets"][0]
    assert secret["keyValues"] == {"API_KEY": "new"}
    assert secret["rotation"] == {"lastRotated": json.loads(result.stdout)["lastRotated"], "rotateEveryDays": 90, "owner": "me"}
    assert secret["rotation"]["lastRotated"] != "2020-01-01"


def test_add_keeps_a_login_saved_while_the_person_was_answering(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    path = tmp_path / "secrets.json"
    _write(path, "a")

    def answer(input_path: str) -> object:
        _ = input_path
        _write(path, "a", "other")
        return _login("mine")

    monkeypatch.setattr(cli_config_secrets_add, "_read_input_entry", answer)
    result = CliRunner().invoke(cli_config_secrets.get_app(), ["add", "-p", str(path), "--input", "given"])

    assert result.exit_code == 0, result.output
    assert list(_values(path)) == ["a", "other", "mine"]


def test_add_to_a_missing_file_fails_before_asking(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    def answer(input_path: str) -> object:
        raise AssertionError(f"asked for {input_path}")

    monkeypatch.setattr(cli_config_secrets_add, "_read_input_entry", answer)
    result = CliRunner().invoke(cli_config_secrets.get_app(), ["add", "-p", str(tmp_path / "missing.json"), "--input", "given"])

    assert result.exit_code == 1
    assert "Pass --create to create it" in result.output


def test_add_creates_a_private_file(tmp_path: Path) -> None:
    path = tmp_path / "new" / "secrets.json"

    result = CliRunner().invoke(cli_config_secrets.get_app(), ["add", "-p", str(path), "--create", "--input", "-"], input=json.dumps(_login("a")))

    assert result.exit_code == 0, result.output
    assert _values(path) == {"a": "a-old"}
    assert path.stat().st_mode & 0o777 == 0o600


def test_simultaneous_adds_all_survive(tmp_path: Path) -> None:
    path = tmp_path / "secrets.json"
    _write(path, "a")

    def add(number: int) -> None:
        with lock_secrets_file(path) as locked:
            add_secrets_entry(locked, entry=_login(f"n{number}"), create=False, replace=False, dry_run=False)

    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(add, range(40)))

    assert set(_values(path)) == {"a", *(f"n{number}" for number in range(40))}


def test_subset_appends_to_and_replaces_its_output(tmp_path: Path) -> None:
    source, output = tmp_path / "secrets.json", tmp_path / "out" / "subset.json"
    _write(source, "a", "b", "c")

    for name, on_conflict in (("a", "throw-error"), ("b", "append")):
        subset_secrets_file(source, output, on_conflict=on_conflict, preview_secrets=False, names=[name], entry_indices=[], all_matches=False, dry_run=False)
    assert list(_values(output)) == ["a", "b"]
    assert output.stat().st_mode & 0o777 == 0o600

    subset_secrets_file(source, output, on_conflict="overwrite", preview_secrets=False, names=["c"], entry_indices=[], all_matches=False, dry_run=False)
    assert list(_values(output)) == ["c"]
