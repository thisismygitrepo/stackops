from pathlib import Path

import pytest

from stackops.scripts.python.helpers.helpers_agents.agent_descriptors import cortex as cortex_descriptor
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import InteractivePromptRequest
from stackops.scripts.python.helpers.helpers_agents.cortex_launch import cortex_prompt_argument, render_cortex_prompt_command

MULTILINE_PROMPT = "# Context\r\nTask:\n-----\n\n# Prompt\nuse 10 agents\n"


def test_windows_cortex_prompt_is_flattened_to_single_line() -> None:
    rendered = render_cortex_prompt_command(command=["cortex", "--bypass"], prompt_file=Path("C:/tmp/p.md"), is_windows=True)
    assert "-p ((Get-Content -Raw" in rendered
    assert """-replace "`r?`n", ' ')""" in rendered


def test_cortex_prompt_argument_flattens_only_on_windows() -> None:
    assert cortex_prompt_argument(prompt=MULTILINE_PROMPT, is_windows=True) == "# Context Task: -----  # Prompt use 10 agents"
    assert cortex_prompt_argument(prompt=MULTILINE_PROMPT, is_windows=False) == MULTILINE_PROMPT


@pytest.mark.parametrize("host_system", ["Windows", "Linux"])
def test_cortex_interactive_launches_pass_whole_prompt(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, host_system: str) -> None:
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(cortex_descriptor.platform, "system", lambda: host_system)
    expected = cortex_prompt_argument(prompt=MULTILINE_PROMPT, is_windows=host_system == "Windows")
    descriptor = cortex_descriptor.DESCRIPTOR
    assert descriptor.interactive_prompt is not None and not isinstance(descriptor.interactive_prompt, str)
    assert descriptor.config.session is not None

    run_prompt = descriptor.interactive_prompt(InteractivePromptRequest(prompt=MULTILINE_PROMPT, reasoning_effort=None, external_sandbox=False))
    run_interactive = descriptor.config.session.build_command(MULTILINE_PROMPT)

    assert run_prompt == ["cortex", "--bypass", "--", expected]
    assert run_interactive == ["cortex", "--bypass", "--", expected]
