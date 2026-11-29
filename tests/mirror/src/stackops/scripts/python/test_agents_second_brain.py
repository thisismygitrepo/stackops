from importlib.resources import files
from pathlib import Path

import pytest
from typer.testing import CliRunner

from stackops.scripts.python import agents
from stackops.scripts.python.agents_second_brain import configure_second_brain


BUNDLE = files("stackops.scripts.python").joinpath("second-brain")
INSTRUCTIONS_TEXT = BUNDLE.joinpath("AGENTS.md").read_text(encoding="utf-8")
SECRETS_TEXT = BUNDLE.joinpath("guidelines", "secrets.md").read_text(encoding="utf-8")
BUNDLED_FILES = {Path("AGENTS.md"): INSTRUCTIONS_TEXT, Path("guidelines", "secrets.md"): SECRETS_TEXT}


def test_init_installs_bundled_instructions(tmp_path: Path) -> None:
    second_brain_path, actions = configure_second_brain(home=tmp_path, bundled_files=BUNDLED_FILES, overwrite=False)

    assert second_brain_path == tmp_path.joinpath("code", "agents", "second-brain")
    assert actions == {Path("AGENTS.md"): "created", Path("guidelines", "secrets.md"): "created"}
    assert second_brain_path.joinpath("AGENTS.md").read_text(encoding="utf-8") == INSTRUCTIONS_TEXT
    assert second_brain_path.joinpath("guidelines", "secrets.md").read_text(encoding="utf-8") == SECRETS_TEXT


def test_init_preserves_existing_instructions_without_overwrite(tmp_path: Path) -> None:
    instructions_path = tmp_path.joinpath("code", "agents", "second-brain", "AGENTS.md")
    instructions_path.parent.mkdir(parents=True)
    instructions_path.write_text("keep this", encoding="utf-8")

    _second_brain_path, actions = configure_second_brain(home=tmp_path, bundled_files=BUNDLED_FILES, overwrite=False)

    assert actions == {Path("AGENTS.md"): "kept", Path("guidelines", "secrets.md"): "created"}
    assert instructions_path.read_text(encoding="utf-8") == "keep this"


def test_init_replaces_existing_instructions_with_overwrite(tmp_path: Path) -> None:
    instructions_path = tmp_path.joinpath("code", "agents", "second-brain", "AGENTS.md")
    instructions_path.parent.mkdir(parents=True)
    instructions_path.write_text("discard this", encoding="utf-8")

    _second_brain_path, actions = configure_second_brain(home=tmp_path, bundled_files=BUNDLED_FILES, overwrite=True)

    assert actions == {Path("AGENTS.md"): "overwritten", Path("guidelines", "secrets.md"): "created"}
    assert instructions_path.read_text(encoding="utf-8") == INSTRUCTIONS_TEXT


def test_init_adds_instructions_to_existing_second_brain(tmp_path: Path) -> None:
    second_brain_path = tmp_path.joinpath("code", "agents", "second-brain")
    existing_file = second_brain_path.joinpath("keep.md")
    existing_file.parent.mkdir(parents=True)
    existing_file.write_text("keep this", encoding="utf-8")

    second_brain_path, actions = configure_second_brain(home=tmp_path, bundled_files=BUNDLED_FILES, overwrite=False)

    assert set(actions.values()) == {"created"}
    assert existing_file.read_text(encoding="utf-8") == "keep this"
    assert second_brain_path.joinpath("AGENTS.md").read_text(encoding="utf-8") == INSTRUCTIONS_TEXT


def test_init_refuses_to_replace_existing_configuration_file(tmp_path: Path) -> None:
    second_brain_path = tmp_path.joinpath("code", "agents", "second-brain")
    second_brain_path.parent.mkdir(parents=True)
    second_brain_path.write_text("keep this", encoding="utf-8")

    with pytest.raises(FileExistsError):
        configure_second_brain(home=tmp_path, bundled_files=BUNDLED_FILES, overwrite=False)

    assert second_brain_path.read_text(encoding="utf-8") == "keep this"


def test_init_help_exposes_alias_and_overwrite_option() -> None:
    result = CliRunner().invoke(agents.get_app(), ["second-brain", "init", "--help"], terminal_width=120)
    alias_result = CliRunner().invoke(agents.get_app(), ["second-brain", "i", "--help"], terminal_width=120)

    assert result.exit_code == 0, result.output
    assert alias_result.exit_code == 0, alias_result.output
    assert "--overwrite" in result.output
    assert "--overwrite" in alias_result.output
