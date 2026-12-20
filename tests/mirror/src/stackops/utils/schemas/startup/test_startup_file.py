from pathlib import Path

import pytest

from stackops.utils.schemas.startup.startup_command import parse_startup_command
from stackops.utils.schemas.startup.startup_file import read_startup_file, write_startup_file
from stackops.utils.schemas.startup.startup_types import StartupFile


def test_parse_startup_command_handles_quoted_arguments() -> None:
    tokens = parse_startup_command(command_text='''rclone mount "gdrive:My Drive" /mnt/drive --flag=100%''')
    assert tokens == ("rclone", "mount", "gdrive:My Drive", "/mnt/drive", "--flag=100%")


@pytest.mark.parametrize(
    ("command_text", "message"),
    [
        ("", "cannot be empty"),
        ("   ", "leading or trailing whitespace"),
        (" dagu start-all", "leading or trailing whitespace"),
        ("dagu start-all ", "leading or trailing whitespace"),
        ("dagu\nstart-all", "single line"),
        ("dagu\rstart-all", "single line"),
        ("dagu\x00start-all", "single line"),
        ('dagu "unterminated', "Invalid quoting"),
    ],
)
def test_parse_startup_command_rejects_invalid_inputs(command_text: str, message: str) -> None:
    with pytest.raises(ValueError, match=message):
        parse_startup_command(command_text=command_text)


def test_startup_file_round_trips_all_kinds(tmp_path: Path) -> None:
    startup_path = tmp_path / "startup.yaml"
    document: StartupFile = {
        "version": "0.1",
        "entries": [
            {"kind": "script", "name": "backup.py", "os": ["linux", "darwin"], "when": "login"},
            {"kind": "layout", "name": "work", "os": ["linux"], "when": "boot"},
            {"kind": "command", "name": "dagu start-all", "os": ["linux"], "when": "boot"},
            {"kind": "command", "name": "dagu start-all", "os": ["darwin", "windows"], "when": "login"},
        ],
    }

    write_startup_file(path=startup_path, startup_file=document)
    assert read_startup_file(path=startup_path) == document


@pytest.mark.parametrize("systems", (["darwin"], ["windows"], ["linux", "darwin"]))
def test_read_startup_file_rejects_boot_on_non_linux(tmp_path: Path, systems: list[str]) -> None:
    startup_path = tmp_path / "startup.yaml"
    os_lines = "\n".join(f"""      - {system}""" for system in systems)
    startup_path.write_text(
        f"""version: "0.1"
entries:
  - kind: command
    name: dagu start-all
    os:
{os_lines}
    when: boot
""",
        encoding="utf-8",
    )

    with pytest.raises(ValueError, match="supported on linux only"):
        read_startup_file(path=startup_path)


def test_read_startup_file_rejects_duplicate_command_for_same_os(tmp_path: Path) -> None:
    startup_path = tmp_path / "startup.yaml"
    startup_path.write_text(
        """version: "0.1"
entries:
  - kind: command
    name: dagu start-all
    os:
      - linux
    when: login
  - kind: command
    name: dagu start-all
    os:
      - linux
    when: boot
""",
        encoding="utf-8",
    )

    with pytest.raises(ValueError, match="already listed for linux"):
        read_startup_file(path=startup_path)
