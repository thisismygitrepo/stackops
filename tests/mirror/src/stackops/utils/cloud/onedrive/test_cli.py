import json
import importlib
from pathlib import Path
import sys

import pytest
from typer.testing import CliRunner

from stackops.secrets.models import SecretsFile
from stackops.utils.cli_utils import interaction
from stackops.utils.cloud.onedrive import cli as onedrive_cli


def _write_unrelated_secrets_file(secrets_path: Path) -> None:
    secrets_file: SecretsFile = {
        "version": "0.5",
        "entries": [
            {
                "name": "unrelated",
                "secrets": [{"name": "token", "tags": [], "scopes": [], "keyValues": {"UNRELATED_TOKEN": "secret"}}],
            }
        ],
    }
    secrets_path.write_text(json.dumps(secrets_file), encoding="utf-8")


def test_add_prompts_for_account_details_and_accounts_lists_the_result(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    secrets_path = tmp_path / "secrets.json"
    _write_unrelated_secrets_file(secrets_path)
    monkeypatch.setattr(onedrive_cli, "SECRETS_DOFILE", secrets_path)
    monkeypatch.setattr(interaction, "is_interactive", lambda: True)
    runner = CliRunner()

    add_result = runner.invoke(onedrive_cli.get_app(), ["add-account"], input="odp\napplication-client-id\n")
    alias_add_result = runner.invoke(
        onedrive_cli.get_app(),
        ["A", "personal", "--client-id", "personal-client-id"],
    )
    accounts_result = runner.invoke(onedrive_cli.get_app(), ["accounts"])
    alias_accounts_result = runner.invoke(onedrive_cli.get_app(), ["r"])

    assert add_result.exit_code == 0, add_result.output
    assert "OneDrive account name" in add_result.output
    assert "Microsoft Application (client) ID" in add_result.output
    assert f"Added OneDrive CLI account 'odp' to {secrets_path}." in add_result.output
    assert "Next: cloud onedrive auth odp" in add_result.output
    assert alias_add_result.exit_code == 0, alias_add_result.output
    assert f"Added OneDrive CLI account 'personal' to {secrets_path}." in alias_add_result.output
    assert accounts_result.exit_code == 0, accounts_result.output
    assert "ACCOUNT" in accounts_result.output
    assert "AUTHENTICATION" in accounts_result.output
    assert "odp" in accounts_result.output
    assert "personal" in accounts_result.output
    assert accounts_result.output.count("required") == 2
    assert "application-client-id" not in accounts_result.output
    assert alias_accounts_result.exit_code == 0, alias_accounts_result.output
    assert alias_accounts_result.output == accounts_result.output


def test_help_exposes_account_creation_and_listing_commands() -> None:
    result = CliRunner().invoke(onedrive_cli.get_app(), ["--help"])

    assert result.exit_code == 0, result.output
    assert "add" in result.output
    assert "<A>" in result.output
    assert "Add a OneDrive CLI account" in result.output
    assert "accounts" in result.output
    assert "<r>" in result.output
    assert "List defined OneDrive CLI accounts" in result.output


def test_help_does_not_import_command_implementations(monkeypatch: pytest.MonkeyPatch) -> None:
    for module_name in ("accounts", "auth", "errors", "file_ops", "items", "output"):
        monkeypatch.setitem(sys.modules, f"""stackops.utils.cloud.onedrive.{module_name}""", None)
    importlib.reload(onedrive_cli)

    result = CliRunner().invoke(onedrive_cli.get_app(), ["--help"])

    assert result.exit_code == 0, result.output
    assert "Authenticate with Microsoft" in result.output
