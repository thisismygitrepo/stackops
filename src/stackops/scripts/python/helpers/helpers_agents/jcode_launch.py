from pathlib import Path
import shlex
from typing import Final

from stackops.scripts.python.helpers.helpers_agents.agents_shell import quote_for_shell
from stackops.utils.schemas.fire_agents.fire_agents_types import PROVIDER

_JCODE_PROVIDER_BY_STACKOPS_PROVIDER: Final[dict[PROVIDER, str]] = {
    "azure": "azure",
    "azure-openai-responses": "azure",
    "google": "gemini-api",
    "aws": "bedrock",
    "amazon-bedrock": "bedrock",
    "openai": "openai-api",
    "anthropic": "anthropic-api",
    "openrouter": "openrouter",
    "xai": "xai",
    "mistral": "mistral",
    "groq": "groq",
    "cerebras": "cerebras",
    "zai": "zai",
    "opencode": "opencode",
    "opencode-go": "opencode-go",
    "huggingface": "hugging-face",
    "kimi-coding": "kimi",
    "minimax": "minimax",
}


def build_jcode_command(*, model: str | None, provider: PROVIDER | None, headless: bool) -> list[str]:
    command = ["jcode"]
    if headless:
        command.extend(["--quiet", "--no-update", "--no-selfdev"])
    if provider is not None:
        jcode_provider = _JCODE_PROVIDER_BY_STACKOPS_PROVIDER.get(provider)
        if jcode_provider is None:
            raise ValueError(f"""jcode has no provider matching '{provider}'. Omit --provider to use the account jcode is logged in to.""")
        command.extend(["--provider", jcode_provider])
    if model is not None:
        command.extend(["--model", model])
    if headless:
        command.extend(["run", "--"])
    return command


def disable_jcode_telemetry(*, script: str, is_windows: bool) -> str:
    if is_windows:
        return f"""$env:JCODE_NO_TELEMETRY = '1'; {script}"""
    return f"""JCODE_NO_TELEMETRY=1 {script}"""


def render_jcode_prompt_command(*, command: list[str], prompt_file: Path, is_windows: bool) -> str:
    prompt_path = quote_for_shell(str(prompt_file), is_windows=is_windows)
    if is_windows:
        invocation = "& " + " ".join(quote_for_shell(argument, is_windows=True) for argument in command)
        script = f"""{invocation} (Get-Content -Raw -Encoding UTF8 {prompt_path})"""
    else:
        script = f"""{shlex.join(command)} "$(cat {prompt_path})\""""
    return disable_jcode_telemetry(script=script, is_windows=is_windows)
