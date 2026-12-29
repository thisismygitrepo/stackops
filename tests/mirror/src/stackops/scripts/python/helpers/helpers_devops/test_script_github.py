from pathlib import Path
from unittest.mock import Mock

import pytest
import requests
from typer.testing import CliRunner

from stackops.scripts.python.helpers.helpers_devops import cli_scripts, run_script, script_github
from stackops.utils import code


REPOSITORY_FILES: dict[str, str] = {
    "python/gh.py": "100644",
    "python/test_gh.py": "100644",
    "python/__init__.py": "100644",
    "python/link.py": "120000",
    "python": "040000",
    "shell/setup.sh": "100755",
    "windows/setup.ps1": "100644",
    "windows/legacy.bat": "100644",
    "notes.md": "100644",
}


@pytest.fixture
def launched(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Mock:
    def get(url: str, headers: dict[str, str], timeout: int) -> Mock:
        _ = headers, timeout
        prefix = "https://api.github.com/repos/octocat/machineconfig/git/"
        if url == f"{prefix}trees/HEAD:scripts?recursive=1":
            tree = [{"path": path, "mode": mode, "sha": f"sha-of-{path}"} for path, mode in REPOSITORY_FILES.items()]
            return Mock(spec=requests.Response, status_code=200, headers={}, json=Mock(return_value={"tree": tree}))
        if url.startswith(f"{prefix}blobs/"):
            return Mock(spec=requests.Response, status_code=200, headers={}, content=url.removeprefix(f"{prefix}blobs/").encode())
        return Mock(spec=requests.Response, status_code=404, headers={})

    launch = Mock(side_effect=SystemExit(0))
    monkeypatch.setattr(script_github.requests, "get", get)
    monkeypatch.setattr(code, "exit_then_run_shell_script", launch)
    monkeypatch.setattr(run_script.Path, "home", Mock(return_value=tmp_path))
    return launch


@pytest.mark.parametrize(
    ("name", "expected"),
    (
        ("gh", "python/gh.py"),
        ("gh.py", "python/gh.py"),
        ("python/gh", "python/gh.py"),
        ("test_", "python/test_gh.py"),
        ("setup.sh", "shell/setup.sh"),
        ("setup.ps1", "windows/setup.ps1"),
    ),
)
def test_github_script_is_downloaded_and_run(launched: Mock, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, name: str, expected: str) -> None:
    workspace = tmp_path / "workspace"
    workspace.mkdir()
    (workspace / "gh.py").write_text("local", encoding="utf-8")
    monkeypatch.chdir(workspace)

    result = CliRunner().invoke(cli_scripts.get_app(), ["run", "--github", "octocat", name, "--flag", "two words"])

    assert result.exit_code == 0, result.output
    target = tmp_path.joinpath("tmp_results", "tmp_scripts", "github", "octocat", expected)
    assert target.read_text(encoding="utf-8") == f"sha-of-{expected}"
    script = launched.call_args.kwargs["script"]
    assert str(target) in script
    assert script.endswith("--flag 'two words'")


@pytest.mark.parametrize(
    ("arguments", "exit_code", "message"),
    (
        (["-g", "octocat", "legacy"], 1, "Could not find script"),
        (["-g", "octocat", "link"], 1, "Could not find script"),
        (["-g", "someone-else", "gh"], 1, "No public scripts folder"),
        (["-g", "octocat"], 1, "must provide a script name"),
        (["-g", "octocat/other", "gh"], 2, "not a GitHub username"),
        (["-g", "octocat", "-s", "user", "gh"], 2, "--source"),
        (["-g", "octocat", "-c", "gh"], 2, "--command"),
    ),
)
def test_github_script_is_not_run(launched: Mock, arguments: list[str], exit_code: int, message: str) -> None:
    result = CliRunner().invoke(cli_scripts.get_app(), ["run", *arguments])

    assert result.exit_code == exit_code, result.output
    assert message in result.stderr
    launched.assert_not_called()


def test_ambiguous_github_scripts_show_source(launched: Mock) -> None:
    result = CliRunner().invoke(cli_scripts.get_app(), ["run", "-g", "octocat", "setup", "--help"])

    assert result.exit_code == 1, result.output
    assert "Found 2 scripts matching 'setup'." in result.stderr
    assert (
        """Source: https://github.com/octocat/machineconfig/tree/HEAD/scripts
  - shell/setup.sh
  - windows/setup.ps1"""
        in result.stderr
    )
    assert "Give the full path or re-run with --interactive to choose one." in result.stderr
    launched.assert_not_called()


def test_interactive_github_scripts_show_source(launched: Mock, monkeypatch: pytest.MonkeyPatch) -> None:
    choose = Mock(return_value="shell/setup.sh")
    monkeypatch.setattr("stackops.utils.cli_utils.interaction.require_interactive", Mock())
    monkeypatch.setattr("stackops.utils.options_utils.options.choose_from_options", choose)

    result = CliRunner().invoke(cli_scripts.get_app(), ["run", "-g", "octocat", "--interactive", "setup", "--help"])

    assert result.exit_code == 0, result.output
    choose.assert_called_once_with(
        ["shell/setup.sh", "windows/setup.ps1"],
        multi=False,
        msg="Select a script from https://github.com/octocat/machineconfig/tree/HEAD/scripts:",
        tv=True,
    )
    launched.assert_called_once()


def test_exhausted_rate_limit_is_explained(launched: Mock, monkeypatch: pytest.MonkeyPatch) -> None:
    limited = Mock(spec=requests.Response, status_code=403, headers={"X-RateLimit-Remaining": "0"})
    monkeypatch.setattr(script_github.requests, "get", Mock(return_value=limited))

    result = CliRunner().invoke(cli_scripts.get_app(), ["run", "-g", "octocat", "gh"])

    assert result.exit_code == 1
    assert "hourly limit" in result.stderr
    launched.assert_not_called()
