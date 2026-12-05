import errno
import platform
import shlex
import subprocess
from configparser import ConfigParser
from dataclasses import dataclass
from pathlib import Path
from unittest.mock import MagicMock, call

import pytest
from typer.testing import CliRunner

from stackops.scripts.python.cloud import get_app
from stackops.scripts.python.helpers.helpers_cloud import cloud_mount, cloud_mount_directory, cloud_mount_tmux
from stackops.scripts.python.helpers.helpers_cloud.cloud_mount_background import MountReceipt
from stackops.utils import default_multiplexer
from stackops.utils.cli_utils import interaction
from stackops.utils.options_utils import options


@dataclass(frozen=True)
class MountDependencies:
    run: MagicMock
    launch: MagicMock
    tmux: MagicMock
    choose: MagicMock
    directory: MagicMock


def _mounted_receipt(remote: str, arguments: list[str], mount_path: Path, timeout: float) -> MountReceipt:
    _ = arguments, timeout
    return {"remote": remote, "mount_path": str(mount_path), "status": "mounted", "pid": 4_242, "log_path": None}


@pytest.fixture
def mount_dependencies(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> MountDependencies:
    config = ConfigParser()
    config.read_dict({"odOracle": {"type": "onedrive"}, "team's drive": {"type": "drive"}})
    dependencies = MountDependencies(
        run=MagicMock(spec=subprocess.run),
        launch=MagicMock(side_effect=_mounted_receipt),
        tmux=MagicMock(return_value="tmux attach"),
        choose=MagicMock(return_value=["odOracle", "team's drive"]),
        directory=MagicMock(return_value=False),
    )
    monkeypatch.setattr(default_multiplexer, "DOTFILES_STACKOPS_CONFIG_PATH", tmp_path / "config.yaml")
    monkeypatch.setattr(cloud_mount, "get_rclone_config", MagicMock(return_value=config))
    monkeypatch.setattr(cloud_mount, "launch_background_mount", dependencies.launch)
    monkeypatch.setattr(cloud_mount_tmux, "build_tmux_launch_command", dependencies.tmux)
    monkeypatch.setattr(cloud_mount_directory, "prepare_unix_mount_directory", dependencies.directory)
    monkeypatch.setattr(subprocess, "run", dependencies.run)
    monkeypatch.setattr(Path, "mkdir", MagicMock())
    monkeypatch.setattr(Path, "is_mount", MagicMock(return_value=False))
    monkeypatch.setattr(platform, "system", MagicMock(return_value="Linux"))
    monkeypatch.setattr(options, "choose_from_options", dependencies.choose)
    return dependencies


@pytest.fixture
def interactive_terminal(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(interaction, "is_interactive", lambda: True)


@pytest.mark.parametrize("flag", ["--daemon", "-D"])
@pytest.mark.parametrize("system_name", ["Linux", "Darwin"])
def test_daemon_mounts_preserve_arguments_and_skip_tmux(
    mount_dependencies: MountDependencies, monkeypatch: pytest.MonkeyPatch, flag: str, system_name: str
) -> None:
    monkeypatch.setattr(platform, "system", MagicMock(return_value=system_name))
    destination = "/mounts/team's data $(touch surprise)"

    result = CliRunner().invoke(get_app(), ["mount", "odOracle,team's drive", flag, "-d", destination])

    assert result.exit_code == 0, result.output
    for remote in ("odOracle", "team's drive"):
        assert f"""{remote}: {Path(destination) / remote} (mounted, PID 4242)""" in result.output
    assert mount_dependencies.launch.call_args_list == [
        call(
            remote,
            ["rclone", "mount", f"""{remote}:""", str(Path(destination) / remote), "--vfs-cache-mode", "full", "--file-perms=0777"],
            Path(destination) / remote,
            30.0,
        )
        for remote in ("odOracle", "team's drive")
    ]
    mount_dependencies.run.assert_not_called()
    mount_dependencies.tmux.assert_not_called()
    mount_dependencies.choose.assert_not_called()


@pytest.mark.usefixtures("interactive_terminal")
def test_mount_uses_tmux_by_default_and_quotes_shell_arguments(mount_dependencies: MountDependencies) -> None:
    destination = "/mounts/team's data $(touch surprise)"

    result = CliRunner().invoke(get_app(), ["mount", "team's drive", "--destination", destination])

    assert result.exit_code == 0, result.output
    mount_dependencies.tmux.assert_called_once_with(
        mount_commands={
            "team's drive": shlex.join([
                "rclone", "mount", "team's drive:", destination, "--vfs-cache-mode", "full", "--file-perms=0777",
            ])
        },
        mount_locations={"team's drive": destination},
        session_name="cloud-mount",
        unmounted_clouds={"team's drive"},
    )
    mount_dependencies.run.assert_called_once_with("tmux attach", shell=True, check=True)
    mount_dependencies.launch.assert_not_called()


@pytest.mark.usefixtures("interactive_terminal")
def test_daemon_mounts_interactive_selection(mount_dependencies: MountDependencies) -> None:
    result = CliRunner().invoke(get_app(), ["mount", "--daemon", "--destination", "/mounts"])

    assert result.exit_code == 0, result.output
    assert mount_dependencies.launch.call_count == 2
    mount_dependencies.choose.assert_called_once()
    mount_dependencies.run.assert_not_called()
    mount_dependencies.tmux.assert_not_called()


@pytest.mark.parametrize(
    "failure",
    [OSError(errno.EACCES, "Permission denied"), subprocess.CalledProcessError(returncode=1, cmd="fusermount3")],
)
@pytest.mark.usefixtures("interactive_terminal")
def test_mount_directory_failure_aborts_before_launch(mount_dependencies: MountDependencies, failure: Exception) -> None:
    mount_dependencies.directory.side_effect = failure

    result = CliRunner().invoke(get_app(), ["mount", "odOracle", "--destination", "/mounts"])

    assert result.exit_code == 1, result.output
    assert "Could not prepare mount directory" in result.output
    assert "completed successfully" not in result.output
    mount_dependencies.run.assert_not_called()
    mount_dependencies.launch.assert_not_called()
    mount_dependencies.tmux.assert_not_called()


@pytest.mark.usefixtures("interactive_terminal")
def test_recovered_mount_restarts_its_existing_tmux_service(mount_dependencies: MountDependencies) -> None:
    mount_dependencies.directory.return_value = True

    result = CliRunner().invoke(get_app(), ["mount", "odOracle", "--destination", "/mounts"])

    assert result.exit_code == 0, result.output
    assert "Detached disconnected mount" in result.output
    assert mount_dependencies.tmux.call_args.kwargs["unmounted_clouds"] == {"odOracle"}


@pytest.mark.usefixtures("interactive_terminal")
def test_existing_mount_preserves_its_tmux_window(mount_dependencies: MountDependencies, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(Path, "is_mount", MagicMock(return_value=True))

    result = CliRunner().invoke(get_app(), ["mount", "odOracle", "--destination", "/mounts"])

    assert result.exit_code == 0, result.output
    assert mount_dependencies.tmux.call_args.kwargs["unmounted_clouds"] == set()


@pytest.mark.parametrize(
    "failure",
    [RuntimeError("Mount odOracle exited with code 7; see /logs/mount.log."), FileNotFoundError("rclone missing")],
)
def test_daemon_failure_exits_without_success_message(mount_dependencies: MountDependencies, failure: OSError | RuntimeError) -> None:
    mount_dependencies.launch.side_effect = failure

    result = CliRunner().invoke(get_app(), ["mount", "odOracle", "--daemon", "--destination", "/mounts"])

    assert result.exit_code == 1, result.output
    assert str(failure) in result.output
    assert "completed successfully" not in result.output
    mount_dependencies.launch.assert_called_once()
    mount_dependencies.run.assert_not_called()
    mount_dependencies.tmux.assert_not_called()
