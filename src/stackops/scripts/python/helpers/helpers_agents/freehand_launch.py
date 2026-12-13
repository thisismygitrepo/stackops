from pathlib import Path
import shlex

from stackops.scripts.python.helpers.helpers_agents.agents_shell import quote_for_shell
from stackops.scripts.python.helpers.helpers_agents.freehand_providers import freehand_provider_arguments
from stackops.utils.schemas.fire_agents.fire_agents_types import PROVIDER, ReasoningEffort


def build_freehand_command(*, model: str | None, provider: PROVIDER | None, reasoning_effort: ReasoningEffort | None) -> list[str]:
    command = ["freehand"]
    if provider is not None:
        command.extend(freehand_provider_arguments(provider=provider, model=model))
    if model is not None:
        command.extend(["--model", model])
    if reasoning_effort is not None:
        command.extend(["--effort", reasoning_effort])
    return command


def freehand_first_message(*, text: str) -> str:
    # Freehand reads a first argument that starts with a dash as an option and a single word as one of its subcommands.
    return f""" {text}""" if text.startswith("-") or len(text.split()) < 2 else text


def render_freehand_prompt_command(*, command: list[str], prompt_file: Path, is_windows: bool) -> str:
    prompt_path = quote_for_shell(str(prompt_file), is_windows=is_windows)
    if is_windows:
        invocation = "& " + " ".join(quote_for_shell(argument, is_windows=True) for argument in command)
        return f"""Get-Content -Raw -Encoding UTF8 {prompt_path} | {invocation} --print -"""
    return f"""{shlex.join(command)} --print - < {prompt_path}"""
