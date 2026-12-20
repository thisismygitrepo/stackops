import json
import subprocess
from dataclasses import dataclass

import pytest
from typer.testing import CliRunner

from stackops.scripts.python.agents_local import get_app
from stackops.scripts.python.helpers.helpers_agents.agents_local.ollama import OllamaModel, OllamaStatus
from stackops.utils.default_local_model import LocalModelDefault


@dataclass(frozen=True)
class RecordedRun:
    command: list[str]
    env: dict[str, str] | None


def _stub_subprocess(monkeypatch: pytest.MonkeyPatch, returncode: int) -> list[RecordedRun]:
    recorded: list[RecordedRun] = []

    def fake_run(command: list[str], env: dict[str, str] | None = None, check: bool = False) -> subprocess.CompletedProcess[str]:
        assert check is False
        recorded.append(RecordedRun(command=list(command), env=env))
        return subprocess.CompletedProcess(args=command, returncode=returncode)

    monkeypatch.setattr(subprocess, "run", fake_run)
    return recorded


def test_pull_uses_default_ollama_model_and_host(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("shutil.which", lambda name: "/usr/local/bin/ollama" if name == "ollama" else None)
    monkeypatch.setattr(
        "stackops.utils.default_local_model.resolve_local_model",
        lambda backend: LocalModelDefault(backend="ollama", default_backend="ollama", model="muse-glimmer-1.5"),
    )
    recorded = _stub_subprocess(monkeypatch=monkeypatch, returncode=0)

    result = CliRunner().invoke(get_app(), ["pull", "--host", "192.168.1.10:11434"])

    assert result.exit_code == 0, result.output
    assert len(recorded) == 1
    assert recorded[0].command == ["/usr/local/bin/ollama", "pull", "muse-glimmer-1.5"]
    assert recorded[0].env is not None
    assert recorded[0].env["OLLAMA_HOST"] == "http://192.168.1.10:11434"


def test_pull_fails_when_no_model_and_no_default(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("shutil.which", lambda name: "/usr/local/bin/ollama" if name == "ollama" else None)
    monkeypatch.setattr(
        "stackops.utils.default_local_model.resolve_local_model",
        lambda backend: LocalModelDefault(backend="ollama", default_backend="vllm", model=None),
    )

    result = CliRunner().invoke(get_app(), ["pull"])

    assert result.exit_code == 1
    assert "devops config setup local-model" in result.output


def test_rm_rejects_empty_and_mixed_all(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("shutil.which", lambda name: "/usr/local/bin/ollama" if name == "ollama" else None)
    runner = CliRunner()

    empty_result = runner.invoke(get_app(), ["rm"])
    mixed_result = runner.invoke(get_app(), ["rm", "qwen4:35b", "--all"])

    assert empty_result.exit_code == 2
    assert mixed_result.exit_code == 2


def test_rm_all_only_removes_local_models(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("shutil.which", lambda name: "/usr/local/bin/ollama" if name == "ollama" else None)
    monkeypatch.setattr(
        "stackops.scripts.python.helpers.helpers_agents.agents_local.ollama.collect_ollama_status",
        lambda host, timeout: OllamaStatus(
            host=host,
            cli_path="/usr/local/bin/ollama",
            version="0.40.25",
            models=(
                OllamaModel(name="a:latest", size=10, family="a", parameter_size="7B", quantization_level="Q4", modified_at="", remote=False),
                OllamaModel(name="cloud:latest", size=0, family="c", parameter_size="70B", quantization_level="", modified_at="", remote=True),
                OllamaModel(name="b:latest", size=20, family="b", parameter_size="14B", quantization_level="Q4", modified_at="", remote=False),
            ),
            running_models=(),
            errors=(),
        ),
    )
    recorded = _stub_subprocess(monkeypatch=monkeypatch, returncode=0)

    result = CliRunner().invoke(get_app(), ["rm", "--all"])

    assert result.exit_code == 0, result.output
    assert len(recorded) == 1
    assert recorded[0].command == ["/usr/local/bin/ollama", "rm", "a:latest", "b:latest"]


def test_connect_configures_integration_with_default_model(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("shutil.which", lambda name: "/usr/local/bin/ollama" if name == "ollama" else None)
    monkeypatch.setattr(
        "stackops.utils.default_local_model.resolve_local_model",
        lambda backend: LocalModelDefault(backend="ollama", default_backend="ollama", model="muse-glimmer-1.5"),
    )
    recorded = _stub_subprocess(monkeypatch=monkeypatch, returncode=0)

    result = CliRunner().invoke(get_app(), ["connect", "pi"])

    assert result.exit_code == 0, result.output
    assert len(recorded) == 1
    assert recorded[0].command == ["/usr/local/bin/ollama", "launch", "pi", "--config", "--model", "muse-glimmer-1.5", "--yes"]


def test_connect_restore_and_launch_flags(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("shutil.which", lambda name: "/usr/local/bin/ollama" if name == "ollama" else None)
    recorded = _stub_subprocess(monkeypatch=monkeypatch, returncode=0)
    runner = CliRunner()

    restore_result = runner.invoke(get_app(), ["connect", "pi", "--restore"])
    launch_result = runner.invoke(get_app(), ["connect", "claude", "--model", "muse-glimmer-1.5", "--launch"])
    conflict_result = runner.invoke(get_app(), ["connect", "pi", "--restore", "--model", "muse-glimmer-1.5"])

    assert restore_result.exit_code == 0, restore_result.output
    assert launch_result.exit_code == 0, launch_result.output
    assert conflict_result.exit_code == 2
    assert [entry.command for entry in recorded] == [
        ["/usr/local/bin/ollama", "launch", "pi", "--restore", "--yes"],
        ["/usr/local/bin/ollama", "launch", "claude", "--model", "muse-glimmer-1.5", "--yes"],
    ]


def test_doctor_json_includes_default_backend_and_model(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "stackops.scripts.python.agents_local.resolve_local_model",
        lambda backend: LocalModelDefault(backend="ollama", default_backend="ollama", model="muse-glimmer-1.5"),
    )
    monkeypatch.setattr(
        "stackops.scripts.python.helpers.helpers_agents.agents_local.ollama.collect_ollama_status",
        lambda host, timeout: OllamaStatus(
            host=host,
            cli_path="/usr/local/bin/ollama",
            version="0.40.25",
            models=(),
            running_models=(),
            errors=(),
        ),
    )

    result = CliRunner().invoke(get_app(), ["doctor", "--backend", "ollama", "--json"])

    assert result.exit_code == 0, result.output
    payload = json.loads(result.output)
    assert payload["default_backend"] == "ollama"
    assert payload["default_model"] == "muse-glimmer-1.5"
