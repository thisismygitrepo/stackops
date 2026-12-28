from pathlib import Path
from unittest.mock import Mock

import pytest
from typer.testing import CliRunner

from stackops.scripts.python.helpers.helpers_devops import cli_scripts, script_resolution


@pytest.mark.parametrize("options", [[], ["--source", "library"]])
def test_run_requires_a_valid_working_directory(monkeypatch: pytest.MonkeyPatch, options: list[str]) -> None:
    resolve = Mock(side_effect=AssertionError("Cannot resolve a script from a missing working directory"))
    monkeypatch.setattr(script_resolution, "resolve_script", resolve)
    monkeypatch.setattr(Path, "cwd", Mock(side_effect=FileNotFoundError))

    result = CliRunner().invoke(cli_scripts.get_app(), ["r", *options, "chatgpt_random_questions.py"])

    assert result.exit_code == 1
    assert "working directory" in result.stderr
    assert "cd ~" in result.stderr
    resolve.assert_not_called()
