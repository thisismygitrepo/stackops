import platform
import plistlib
import shutil
import subprocess
from pathlib import Path
from typing import Literal

import pytest
from typer.testing import CliRunner

from stackops.scripts.python.helpers.helpers_utils import (
    autostart_apply,
    autostart_command,
    autostart_entry,
    autostart_remembered,
)
from stackops.scripts.python.helpers.helpers_utils.autostart_apply import apply_startup_file, read_startup_drift
from stackops.scripts.python.helpers.helpers_utils.autostart_command import add_startup_command, command_slug, remove_startup_command
from stackops.scripts.python.helpers.helpers_utils.autostart_entry import StartupEntryAdded, StartupEntryFailure, StartupEntryRemoved
from stackops.scripts.python.helpers.helpers_utils.autostart_remembered import StartupEntryRemembered, add_and_remember, remove_and_forget
from stackops.scripts.python.helpers.helpers_utils.autostart_script_constants import (
    COMMAND_SLUG_HASH_LENGTH,
    COMMAND_SLUG_MAX_PREFIX_LENGTH,
    MACOS_COMMAND_TARGET_ENV,
)
from stackops.scripts.python.helpers.helpers_utils.autostart_script_entries import installed_startup_entries, target_of_entry
from stackops.scripts.python.helpers.helpers_utils.machine_utils_app import get_app
from stackops.utils import source_of_truth
from stackops.utils.schemas.startup.startup_command import parse_startup_command
from stackops.utils.schemas.startup.startup_file import read_startup_file, write_startup_file


def _ok_process(*_args: object, **_kwargs: object) -> subprocess.CompletedProcess[str]:
    return subprocess.CompletedProcess(args=[], returncode=0, stdout="", stderr="")


def test_command_slug_is_deterministic_readable_and_collision_resistant() -> None:
    slug_a = command_slug("/usr/local/bin/dagu start-all", parse_startup_command("/usr/local/bin/dagu start-all"))
    slug_b = command_slug("/usr/local/bin/dagu start-all", parse_startup_command("/usr/local/bin/dagu start-all"))
    assert slug_a == slug_b
    assert slug_a.startswith("dagu-start-all-")

    dash_single = command_slug("tool -a", parse_startup_command("tool -a"))
    dash_double = command_slug("tool --a", parse_startup_command("tool --a"))
    assert dash_single != dash_double

    long_command = "rclone mount " + " ".join(f"""--option-{index}=value""" for index in range(20))
    long_slug = command_slug(long_command, parse_startup_command(long_command))
    assert len(long_slug) <= COMMAND_SLUG_MAX_PREFIX_LENGTH + 1 + COMMAND_SLUG_HASH_LENGTH


@pytest.mark.parametrize("system", ("Linux", "Darwin", "Windows"))
def test_command_entry_round_trips_verbatim_across_os(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    system: Literal["Linux", "Darwin", "Windows"],
) -> None:
    home_dir = tmp_path / "home"
    home_dir.mkdir()
    appdata_dir = tmp_path / "appdata"
    appdata_dir.mkdir()
    monkeypatch.setattr(Path, "home", classmethod(lambda _cls: home_dir))
    monkeypatch.setenv("APPDATA", str(appdata_dir))
    monkeypatch.setattr(platform, "system", lambda: system)
    monkeypatch.setattr(subprocess, "run", _ok_process)
    resolved_program = "C:\\tools\\rclone.exe" if system == "Windows" else "/usr/local/bin/rclone"
    monkeypatch.setattr(shutil, "which", lambda _cmd, path=None: resolved_program)

    command_text = '''rclone mount "gdrive:My Drive" /mnt/drive --rate=100% --tag=$HOME'''
    added = add_startup_command(command_text=command_text, search_path="/usr/local/bin:/usr/bin", when="login")
    assert isinstance(added, StartupEntryAdded)
    assert added.entry_file.is_file()
    assert added.command == (resolved_program, "mount", "gdrive:My Drive", "/mnt/drive", "--rate=100%", "--tag=$HOME")

    if system == "Darwin":
        plist_data = plistlib.loads(added.entry_file.read_bytes())
        assert plist_data["EnvironmentVariables"][MACOS_COMMAND_TARGET_ENV] == command_text
        assert "AbandonProcessGroup" not in plist_data

    assert target_of_entry(kind="command", entry_file=added.entry_file, system=system) == command_text
    assert installed_startup_entries(kind="command", system=system) == {added.entry_file: command_text}

    duplicate = add_startup_command(command_text=command_text, search_path="/usr/local/bin:/usr/bin", when="login")
    assert isinstance(duplicate, StartupEntryFailure)
    assert duplicate.reason == "already_added"

    removed = remove_startup_command(command_text=command_text)
    assert isinstance(removed, StartupEntryRemoved)
    assert removed.target == command_text
    assert not added.entry_file.exists()
    assert installed_startup_entries(kind="command", system=system) == {}


def test_command_failures_are_typed(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(Path, "home", classmethod(lambda _cls: tmp_path))
    monkeypatch.setattr(platform, "system", lambda: "Darwin")
    monkeypatch.setattr(shutil, "which", lambda _cmd, path=None: None)

    invalid = add_startup_command(command_text='dagu "unterminated', search_path="/usr/bin", when="login")
    assert isinstance(invalid, StartupEntryFailure)
    assert invalid.reason == "invalid_command"

    missing = add_startup_command(command_text="dagu start-all", search_path="/usr/bin", when="login")
    assert isinstance(missing, StartupEntryFailure)
    assert missing.reason == "missing_program"

    monkeypatch.setattr(shutil, "which", lambda _cmd, path=None: "/usr/local/bin/dagu")
    boot_refused = add_startup_command(command_text="dagu start-all", search_path="/usr/local/bin", when="boot")
    assert isinstance(boot_refused, StartupEntryFailure)
    assert boot_refused.reason == "boot_needs_administrator"

    not_added = remove_startup_command(command_text="dagu start-all")
    assert isinstance(not_added, StartupEntryFailure)
    assert not_added.reason == "not_added"


def test_command_remember_edit_drift_apply_and_forget(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    home_dir = tmp_path / "home"
    home_dir.mkdir()
    startup_yaml = tmp_path / "config" / "startup.yaml"
    monkeypatch.setattr(Path, "home", classmethod(lambda _cls: home_dir))
    monkeypatch.setattr(platform, "system", lambda: "Linux")
    monkeypatch.setattr(subprocess, "run", _ok_process)
    monkeypatch.setattr(shutil, "which", lambda cmd, path=None: f"""/usr/local/bin/{cmd}""")
    monkeypatch.setattr(autostart_remembered, "DOTFILES_STARTUP_YAML_PATH", startup_yaml)
    monkeypatch.setattr(autostart_apply, "DOTFILES_STARTUP_YAML_PATH", startup_yaml)
    monkeypatch.setattr(autostart_entry, "LINGERING_ACCOUNTS_FOLDER", tmp_path / "linger")
    monkeypatch.setattr(autostart_command.Path, "expanduser", lambda self: self)

    remembered = add_and_remember(
        kind="command",
        target="dagu start-all",
        search_path="/usr/local/bin",
        when="login",
        other_systems=("darwin",),
        other_hosts=None,
    )
    assert isinstance(remembered, StartupEntryRemembered)
    assert remembered.remembered_for == ("linux", "darwin")
    assert read_startup_file(path=startup_yaml)["entries"] == [
        {"kind": "command", "name": "dagu start-all", "os": ["linux", "darwin"], "when": "login"}
    ]
    assert read_startup_drift() == autostart_apply.StartupDrift(missing=(), unlisted=())

    # Editing arguments in startup.yaml automatically shows old entry as unlisted and new entry as missing.
    write_startup_file(
        path=startup_yaml,
        startup_file={
            "version": "0.1",
            "entries": [
                {"kind": "command", "name": "dagu start-all --port 8080", "os": ["linux", "darwin"], "when": "login"}
            ],
        },
    )
    drift = read_startup_drift()
    assert [entry["name"] for entry in drift.missing] == ["dagu start-all --port 8080"]
    assert [(entry.kind, entry.name) for entry in drift.unlisted] == [("command", "dagu start-all")]

    applied_no_prune = apply_startup_file(search_path="/usr/local/bin", prune=False)
    assert applied_no_prune.added == ("command dagu start-all --port 8080",)
    assert applied_no_prune.unlisted == ("command dagu start-all",)
    assert applied_no_prune.removed == ()
    assert applied_no_prune.failures == ()

    applied_prune = apply_startup_file(search_path="/usr/local/bin", prune=True)
    assert applied_prune.added == ()
    assert applied_prune.removed == ("command dagu start-all",)
    assert applied_prune.unlisted == ()
    assert applied_prune.failures == ()
    assert read_startup_drift() == autostart_apply.StartupDrift(missing=(), unlisted=())

    removed = remove_and_forget(kind="command", name="dagu start-all --port 8080")
    assert isinstance(removed, StartupEntryRemoved)
    assert read_startup_file(path=startup_yaml)["entries"] == [
        {"kind": "command", "name": "dagu start-all --port 8080", "os": ["darwin"], "when": "login"}
    ]


def test_cli_autostart_add_apply_remove_command(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    home_dir = tmp_path / "home"
    home_dir.mkdir()
    startup_yaml = tmp_path / "config" / "startup.yaml"
    monkeypatch.setattr(Path, "home", classmethod(lambda _cls: home_dir))
    monkeypatch.setattr(platform, "system", lambda: "Linux")
    monkeypatch.setattr(subprocess, "run", _ok_process)
    monkeypatch.setattr(shutil, "which", lambda cmd, path=None: f"""/usr/local/bin/{cmd}""")
    monkeypatch.setattr(source_of_truth, "DOTFILES_STARTUP_YAML_PATH", startup_yaml)
    monkeypatch.setattr(autostart_remembered, "DOTFILES_STARTUP_YAML_PATH", startup_yaml)
    monkeypatch.setattr(autostart_apply, "DOTFILES_STARTUP_YAML_PATH", startup_yaml)
    monkeypatch.setenv("PATH", "/usr/local/bin")

    runner = CliRunner()
    app = get_app()

    add_result = runner.invoke(app, ["autostart-add", "dagu start-all", "--kind", "command", "--os", "darwin"])
    assert add_result.exit_code == 0, add_result.output
    assert "Command dagu start-all starts when you sign in" in add_result.output
    assert "Runs:  /usr/local/bin/dagu start-all" in add_result.output

    apply_result = runner.invoke(app, ["autostart-apply"])
    assert apply_result.exit_code == 0, apply_result.output
    assert "already starts what startup.yaml lists for it" in apply_result.output

    remove_result = runner.invoke(app, ["autostart-remove", "dagu start-all", "--kind", "command"])
    assert remove_result.exit_code == 0, remove_result.output
    assert "Command dagu start-all no longer starts on its own here" in remove_result.output
    assert read_startup_file(path=startup_yaml)["entries"] == [
        {"kind": "command", "name": "dagu start-all", "os": ["darwin"], "when": "login"}
    ]
