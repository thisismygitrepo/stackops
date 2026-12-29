import os
import sys
from unittest.mock import Mock

import pytest

from stackops.scripts.python.helpers.helpers_devops import file_transfer_programs, network_service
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
