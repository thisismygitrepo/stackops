from typing import Annotated

import typer

from stackops.scripts.python.helpers.helpers_agents.agents_local.constants import (
    OLLAMA_DEFAULT_HOST,
    OLLAMA_DEFAULT_PORT,
    OLLAMA_TIMEOUT_SECONDS,
    OllamaLaunchIntegration,
)
from stackops.utils.default_local_model import DEFAULT_OLLAMA_MODEL_HELP


def _resolve_ollama_executable() -> str:
    import shutil

    executable = shutil.which("ollama")
    if executable is None:
        typer.echo("Ollama is not installed or not on PATH. Install it with: devops software install ollama", err=True)
        raise typer.Exit(code=1)
    return executable


def _ollama_environment(host: str | None) -> dict[str, str] | None:
    import os

    from stackops.scripts.python.helpers.helpers_agents.agents_local.server import normalize_host

    if host is None:
        return None
    try:
        normalized = normalize_host(
            host="https://ollama.com" if host.strip() == "ollama.com" else host,
            default_host=OLLAMA_DEFAULT_HOST,
            default_port=OLLAMA_DEFAULT_PORT,
            backend="Ollama",
        )
    except ValueError as error:
        raise typer.BadParameter(str(error), param_hint="--host") from error
    environment = os.environ.copy()
    environment["OLLAMA_HOST"] = normalized
    return environment


def _run_ollama(command: list[str], host: str | None) -> None:
    import subprocess

    environment = _ollama_environment(host=host)
    try:
        result = subprocess.run(command, env=environment, check=False)
    except KeyboardInterrupt:
        raise typer.Exit(code=130) from None
    except OSError as error:
        typer.echo(f"""Could not start {command[0]}: {error}""", err=True)
        raise typer.Exit(code=1) from error

    if result.returncode:
        raise typer.Exit(code=result.returncode if result.returncode > 0 else 128 - result.returncode)


def _resolve_ollama_model(model: str | None) -> str:
    if model is not None:
        cleaned = model.strip()
        if cleaned == "":
            raise typer.BadParameter("Model name cannot be empty.")
        return cleaned

    from stackops.utils.default_local_model import resolve_local_model

    try:
        default_model = resolve_local_model(backend="ollama").model
    except ValueError as error:
        typer.echo(str(error), err=True)
        raise typer.Exit(code=1) from error
    if default_model is None:
        typer.echo(
            "No MODEL was given and no default Ollama model is saved. Pass MODEL, or save one with: devops config setup local-model --backend ollama --model MODEL",
            err=True,
        )
        raise typer.Exit(code=1)
    return default_model


def pull(
    model: Annotated[
        str | None,
        typer.Argument(help=f"""Ollama model tag to download (for example, muse-glimmer-1.5 or qwen3.8:27b). {DEFAULT_OLLAMA_MODEL_HELP}"""),
    ] = None,
    host: Annotated[
        str | None,
        typer.Option("--host", "-H", help="Ollama server address. Defaults to OLLAMA_HOST, then http://127.0.0.1:11434."),
    ] = None,
) -> None:
    executable = _resolve_ollama_executable()
    target_model = _resolve_ollama_model(model=model)
    _run_ollama(command=[executable, "pull", target_model], host=host)


def rm(
    models: Annotated[
        list[str] | None,
        typer.Argument(help="One or more downloaded Ollama model tags to remove."),
    ] = None,
    all_models: Annotated[
        bool,
        typer.Option("--all", "-a", help="Remove every downloaded local Ollama model."),
    ] = False,
    host: Annotated[
        str | None,
        typer.Option("--host", "-H", help="Ollama server address. Defaults to OLLAMA_HOST, then http://127.0.0.1:11434."),
    ] = None,
    timeout: Annotated[
        float | None,
        typer.Option("--timeout", "-t", min=0.1, help="Timeout in seconds when listing models for --all (default: 5)."),
    ] = None,
) -> None:
    import os

    requested = [name.strip() for name in (models or []) if name.strip()]
    if all_models and requested:
        raise typer.BadParameter("Pass either model names or --all, not both.", param_hint="--all")
    if not all_models and not requested:
        raise typer.BadParameter("Name at least one model to remove, or pass --all.")

    executable = _resolve_ollama_executable()
    if all_models:
        from stackops.scripts.python.helpers.helpers_agents.agents_local.ollama import collect_ollama_status

        try:
            status = collect_ollama_status(
                host=host if host is not None else os.environ.get("OLLAMA_HOST", OLLAMA_DEFAULT_HOST),
                timeout=timeout if timeout is not None else OLLAMA_TIMEOUT_SECONDS,
            )
        except ValueError as error:
            raise typer.BadParameter(str(error), param_hint="--host") from error
        if status.models is None:
            details = "; ".join(status.errors) if status.errors else "cannot read downloaded models from Ollama"
            typer.echo(f"""Could not list Ollama models: {details}""", err=True)
            raise typer.Exit(code=1)
        targets = [item.name for item in status.models if not item.remote]
        if not targets:
            typer.echo("No downloaded local Ollama models to remove.")
            return
    else:
        targets = requested

    _run_ollama(command=[executable, "rm", *targets], host=host)


def connect(
    integration: Annotated[
        OllamaLaunchIntegration,
        typer.Argument(help="Agent or editor integration supported by ollama launch (for example, pi, claude, codex, opencode)."),
    ],
    model: Annotated[
        str | None,
        typer.Option("--model", "-m", help=f"""Ollama model tag to configure. {DEFAULT_OLLAMA_MODEL_HELP}"""),
    ] = None,
    restore: Annotated[
        bool,
        typer.Option("--restore", "-r", help="Restore the integration to its default profile instead of configuring an Ollama model."),
    ] = False,
    launch: Annotated[
        bool,
        typer.Option("--launch", "-l", help="Start the integration interactively after configuring it."),
    ] = False,
    host: Annotated[
        str | None,
        typer.Option("--host", "-H", help="Ollama server address. Defaults to OLLAMA_HOST, then http://127.0.0.1:11434."),
    ] = None,
) -> None:
    if restore and model is not None:
        raise typer.BadParameter("--model cannot be used with --restore.", param_hint="--model")
    if restore and launch:
        raise typer.BadParameter("--launch cannot be used with --restore.", param_hint="--launch")

    executable = _resolve_ollama_executable()
    if restore:
        _run_ollama(command=[executable, "launch", integration, "--restore", "--yes"], host=host)
        return

    target_model = _resolve_ollama_model(model=model)
    command = [executable, "launch", integration, "--model", target_model, "--yes"]
    if not launch:
        command.insert(3, "--config")
    _run_ollama(command=command, host=host)
