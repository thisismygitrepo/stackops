import os
from pathlib import Path
from typing import Final

from stackops.utils.sandbox.options import SandboxAccess


PROVIDER_ENVIRONMENT: Final[tuple[str, ...]] = (
    "OPENAI_API_KEY",
    "OPENAI_BASE_URL",
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "ANTHROPIC_OAUTH_TOKEN",
    "ANTHROPIC_BASE_URL",
    "COPILOT_GITHUB_TOKEN",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "GOOGLE_CLOUD_API_KEY",
    "AZURE_OPENAI_API_KEY",
    "AZURE_OPENAI_ENDPOINT",
    "AZURE_OPENAI_BASE_URL",
    "AZURE_OPENAI_API_VERSION",
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "AWS_SESSION_TOKEN",
    "AWS_REGION",
    "AWS_DEFAULT_REGION",
    "AWS_BEARER_TOKEN_BEDROCK",
    "OPENROUTER_API_KEY",
    "AI_GATEWAY_API_KEY",
    "XAI_API_KEY",
    "MISTRAL_API_KEY",
    "GROQ_API_KEY",
    "CEREBRAS_API_KEY",
    "ZAI_API_KEY",
    "OPENCODE_API_KEY",
    "HF_TOKEN",
    "KIMI_API_KEY",
    "MINIMAX_API_KEY",
    "MINIMAX_CN_API_KEY",
    "DEEPSEEK_API_KEY",
)
XDG_DIRECTORIES: Final[tuple[tuple[str, str], ...]] = (
    ("XDG_CONFIG_HOME", ".config"),
    ("XDG_DATA_HOME", ".local/share"),
    ("XDG_STATE_HOME", ".local/state"),
    ("XDG_CACHE_HOME", ".cache"),
)
XDG_ENVIRONMENT: Final[tuple[str, ...]] = tuple(name for name, _suffix in XDG_DIRECTORIES)


def configured_directory(*, name: str, directory: Path) -> Path:
    configured = os.environ.get(name)
    if configured is None or not configured.strip():
        return directory.absolute()
    return Path(configured).expanduser().absolute()


def xdg_directories(*, home: Path) -> dict[str, Path]:
    return {name: configured_directory(name=name, directory=home / suffix) for name, suffix in XDG_DIRECTORIES}


def unique_sandbox_access(*, directories: tuple[Path, ...], environment: tuple[str, ...], environment_overrides: dict[str, str]) -> SandboxAccess:
    return SandboxAccess(
        writable_paths=tuple(dict.fromkeys(directories)),
        environment_names=tuple(dict.fromkeys(environment)),
        environment_overrides=environment_overrides,
    )
