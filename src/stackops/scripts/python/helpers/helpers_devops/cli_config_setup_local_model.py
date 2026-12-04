from typing import Annotated

import typer

from stackops.utils.cli_utils.interaction import require_interactive
from stackops.utils.schemas.config.local_model_types import LocalBackend

LOCAL_MODEL_SETUP_HELP = "Select the default local model and its server and save them in the StackOps config."


def setup_local_model(
    backend: Annotated[
        LocalBackend | None,
        typer.Option("--backend", "-b", help="Use this local model server instead of prompting."),
    ] = None,
    model: Annotated[
        str | None,
        typer.Option("--model", "-m", help="Use this model instead of prompting: an Ollama tag, or a Hugging Face model ID for vLLM."),
    ] = None,
) -> None:
    import os

    from rich.console import Console
    from rich.markup import escape
    from rich.panel import Panel

    from stackops.scripts.python.helpers.helpers_agents.agents_local import constants as local_constants
    from stackops.scripts.python.helpers.helpers_devops.cli_config_setup_config import (
        exit_with_setup_error,
        load_stackops_config_for_setup,
        write_stackops_config,
    )
    from stackops.scripts.python.helpers.helpers_devops.register_interactive import ask_choice, ask_text
    from stackops.utils.default_local_model import BUILTIN_DEFAULT_LOCAL_BACKEND
    from stackops.utils.managed_files import get_managed_file_spec
    from stackops.utils.schemas.config.local_model_types import LOCAL_BACKENDS

    if backend is None or model is None:
        require_interactive("Select the default local model; supply both --backend NAME and --model NAME")
    existing_config = load_stackops_config_for_setup()
    configured_backend = existing_config.get("default_local_backend") if existing_config is not None else None
    selected_backend: LocalBackend = backend if backend is not None else ask_choice(
        "Default local model server",
        help_text="agents local doctor and discover use this one when --backend is omitted.",
        choices=LOCAL_BACKENDS,
        default=configured_backend if configured_backend is not None else BUILTIN_DEFAULT_LOCAL_BACKEND,
    )
    if model is not None:
        selected_model = model.strip()
        if selected_model == "":
            exit_with_setup_error("--model must name a model.")
    else:
        try:
            if selected_backend == "vllm":
                from stackops.scripts.python.helpers.helpers_agents.agents_local.vllm import collect_vllm_status

                vllm_models = collect_vllm_status(
                    host=os.environ.get("VLLM_BASE_URL", local_constants.VLLM_DEFAULT_HOST),
                    timeout=local_constants.VLLM_TIMEOUT_SECONDS,
                    api_key=os.environ.get("VLLM_API_KEY"),
                ).models
                reported = None if vllm_models is None else tuple(served.name for served in vllm_models)
                purpose = "A Hugging Face model ID. agents local serve starts it when no model is named, and agents local doctor marks it."
            else:
                from stackops.scripts.python.helpers.helpers_agents.agents_local.ollama import collect_ollama_status

                ollama_models = collect_ollama_status(
                    host=os.environ.get("OLLAMA_HOST", local_constants.OLLAMA_DEFAULT_HOST), timeout=local_constants.OLLAMA_TIMEOUT_SECONDS,
                ).models
                reported = None if ollama_models is None else tuple(downloaded.name for downloaded in ollama_models if not downloaded.remote)
                purpose = "An Ollama tag, such as the ones ollama list prints. agents local doctor marks it."
        except ValueError as error:
            exit_with_setup_error(str(error))
        if reported is None:
            listing = f"The {selected_backend} server did not answer, so its models are not listed here."
        elif reported:
            listing = f"""On the {selected_backend} server now: {", ".join(reported)}"""
        else:
            listing = f"The {selected_backend} server has no models yet."
        configured_model = existing_config.get("default_local_model") if existing_config is not None and configured_backend == selected_backend else None
        answer = ask_text(
            "Default local model",
            help_text=f"""{purpose}

{listing}""",
            default=configured_model if configured_model is not None else reported[0] if reported else None,
        )
        assert answer is not None
        selected_model = answer
    write_stackops_config(
        existing_config=existing_config,
        values={"default_local_backend": selected_backend, "default_local_model": selected_model},
    )
    Console().print(
        Panel(
            f"""Default local model is now [bold]{escape(selected_model)}[/bold] on [bold]{selected_backend}[/bold].
Saved in {get_managed_file_spec("config").user_path}.""",
            title="Configuration Saved",
            border_style="green",
            padding=(1, 2),
        )
    )
