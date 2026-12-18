from pathlib import Path

import pytest

from stackops.utils.managed_file_operations import initialize_managed_file, validate_managed_file
from stackops.utils.managed_files import get_managed_file_spec, managed_schema_path
from stackops.utils.source_of_truth import DOTFILES_STARTUP_YAML_PATH


def test_startup_managed_file_initializes_and_validates(tmp_path: Path) -> None:
    spec = get_managed_file_spec("startup")
    assert spec.user_path == DOTFILES_STARTUP_YAML_PATH

    startup_path = tmp_path / "startup.yaml"
    initialize_managed_file(spec=spec, data_path=startup_path)

    schema_path = managed_schema_path(spec=spec, data_path=startup_path)
    assert startup_path.is_file()
    assert schema_path.is_file()
    assert startup_path.read_text(encoding="utf-8").startswith(f"""# yaml-language-server: $schema=./{schema_path.name}\n""")
    validate_managed_file(kind="startup", data_path=startup_path)


def test_startup_managed_file_validation_rejects_duplicate_os_entry(tmp_path: Path) -> None:
    startup_path = tmp_path / "startup.yaml"
    startup_path.write_text(
        """version: "0.1"
entries:
  - kind: script
    name: demo.py
    os:
      - linux
    when: login
  - kind: script
    name: demo.py
    os:
      - linux
    when: boot
""",
        encoding="utf-8",
    )

    with pytest.raises(ValueError, match="already listed for linux"):
        validate_managed_file(kind="startup", data_path=startup_path)


@pytest.mark.parametrize("system", ("darwin", "windows"))
def test_startup_managed_file_schema_rejects_boot_on_non_linux(tmp_path: Path, system: str) -> None:
    startup_path = tmp_path / "startup.yaml"
    startup_path.write_text(
        f"""version: "0.1"
entries:
  - kind: command
    name: dagu start-all
    os:
      - {system}
    when: boot
""",
        encoding="utf-8",
    )

    with pytest.raises(ValueError, match="linux"):
        validate_managed_file(kind="startup", data_path=startup_path)


def test_startup_managed_file_validation_rejects_bad_command_quoting(tmp_path: Path) -> None:
    startup_path = tmp_path / "startup.yaml"
    startup_path.write_text(
        """version: "0.1"
entries:
  - kind: command
    name: 'dagu "unterminated'
    os:
      - linux
    when: login
""",
        encoding="utf-8",
    )

    with pytest.raises(ValueError, match="Invalid quoting"):
        validate_managed_file(kind="startup", data_path=startup_path)
