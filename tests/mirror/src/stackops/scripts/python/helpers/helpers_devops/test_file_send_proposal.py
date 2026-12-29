import shlex
from unittest.mock import Mock

import pytest
from typer.testing import CliRunner

from stackops.scripts.python.helpers.helpers_devops import cli_nw, file_receive_encrypted
from stackops.scripts.python.helpers.helpers_devops.file_send_proposal import build_send_story
from stackops.scripts.python.helpers.helpers_devops.file_transfer_proposal import make_up_secret
from stackops.utils.cloud.encryption import EncryptionMode


@pytest.mark.parametrize("relay", (None, "10.0.0.7:443"))
@pytest.mark.parametrize("mode", ("symmetric", "asymmetric"))
def test_receive_accepts_the_command_in_the_story(monkeypatch: pytest.MonkeyPatch, mode: EncryptionMode, relay: str | None) -> None:
    code = make_up_secret()
    password = make_up_secret() if mode == "symmetric" else None
    story = build_send_story(name="report.pdf", code=code, relay=relay, mode=mode, password=password, key_owner="the GPG key of github.com/octocat")
    command = next(line for line in story.splitlines() if line.startswith("devops "))
    receive = Mock()
    monkeypatch.setattr(file_receive_encrypted, "receive_encrypted", receive)

    result = CliRunner().invoke(cli_nw.get_app(), shlex.split(command)[2:])

    assert result.exit_code == 0, result.output
    receive.assert_called_once_with(code=code, relay=relay, mode=mode, password=password)


@pytest.mark.parametrize(
    "arguments",
    (
        ["--propose", "--code", "7121-donor-olympic-bicycle"],
        ["--propose", "--password", "secret", "--encryption", "symmetric"],
        ["--propose", "--qrcode"],
        ["--propose", "--backend", "wormhole"],
        ["--github-key", "octocat", "--encryption", "symmetric"],
        ["--github-key", "octocat", "--recipient", "alice@example.com"],
        ["--github-key", "octocat", "--public-key", "MZXW6"],
        ["--public-key", "MZXW6", "--encryption", "symmetric"],
    ),
)
def test_contradicting_send_options_are_rejected(arguments: list[str]) -> None:
    result = CliRunner().invoke(cli_nw.get_app(), ["send", __file__, *arguments])
    assert result.exit_code == 1
    assert "❌ Error" in result.output
