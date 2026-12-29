import os
import sys
from pathlib import Path
from unittest.mock import Mock

import pytest
import typer

from stackops.scripts.python.helpers.helpers_devops import file_transfer_programs, network_service
from stackops.utils import source_of_truth
from stackops.utils.cli_utils import command_lookup


@pytest.mark.parametrize(("platform", "layer"), (("linux", None), ("win32", "RunAsInvoker")))
def test_only_missing_programs_are_installed(monkeypatch: pytest.MonkeyPatch, platform: str, layer: str | None) -> None:
    layers: list[str | None] = []
    install = Mock(side_effect=lambda _name: layers.append(os.environ.get("__COMPAT_LAYER")))
    monkeypatch.setenv("__COMPAT_LAYER", "")
    monkeypatch.delenv("__COMPAT_LAYER")
    monkeypatch.setattr(sys, "platform", platform)
    monkeypatch.setattr(command_lookup, "check_tool_exists", lambda name: name == "croc")
    monkeypatch.setattr(network_service, "install_service_dependency", install)

    file_transfer_programs.install_missing_programs(("croc", "gpg"))

    install.assert_called_once_with("gpg")
    assert layers == [layer]


@pytest.mark.skipif(sys.platform == "win32", reason="The stand-in for croc is a shell script.")
def test_a_program_in_the_install_folder_is_found_without_that_folder_on_path(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("PATH", str(tmp_path / "elsewhere"))
    monkeypatch.setattr(source_of_truth, "LINUX_INSTALL_PATH", str(tmp_path))
    with pytest.raises(typer.Exit):
        file_transfer_programs.require_programs(("croc",))
    croc = tmp_path / "croc"
    croc.write_text("#!/bin/sh\n", encoding="utf-8")
    croc.chmod(0o755)
    file_transfer_programs.require_programs(("croc",))
