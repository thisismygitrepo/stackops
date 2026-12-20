from dataclasses import dataclass
from typing import Final

from stackops.utils.schemas.config.local_model_types import LocalBackend
from stackops.utils.source_of_truth import DOTFILES_STACKOPS_CONFIG_PATH, read_stackops_config

BUILTIN_DEFAULT_LOCAL_BACKEND: Final[LocalBackend] = "ollama"
DEFAULT_LOCAL_BACKEND_HELP: Final[str] = f"Defaults to `default_local_backend` in {DOTFILES_STACKOPS_CONFIG_PATH}, else {BUILTIN_DEFAULT_LOCAL_BACKEND}."
DEFAULT_LOCAL_MODEL_HELP: Final[str] = f"Defaults to `default_local_model` in {DOTFILES_STACKOPS_CONFIG_PATH} when `default_local_backend` is vllm."
DEFAULT_OLLAMA_MODEL_HELP: Final[str] = f"Defaults to `default_local_model` in {DOTFILES_STACKOPS_CONFIG_PATH} when `default_local_backend` is ollama."


@dataclass(frozen=True, slots=True)
class LocalModelDefault:
    backend: LocalBackend
    default_backend: LocalBackend
    model: str | None


def resolve_local_model(backend: LocalBackend | None) -> LocalModelDefault:
    if not DOTFILES_STACKOPS_CONFIG_PATH.exists():
        resolved_backend = backend if backend is not None else BUILTIN_DEFAULT_LOCAL_BACKEND
        return LocalModelDefault(backend=resolved_backend, default_backend=BUILTIN_DEFAULT_LOCAL_BACKEND, model=None)
    config = read_stackops_config()
    default_backend = config.get("default_local_backend", BUILTIN_DEFAULT_LOCAL_BACKEND)
    resolved_backend = backend if backend is not None else default_backend
    return LocalModelDefault(
        backend=resolved_backend,
        default_backend=default_backend,
        model=config.get("default_local_model") if resolved_backend == default_backend else None,
    )
