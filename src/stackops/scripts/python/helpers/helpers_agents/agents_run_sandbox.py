import shlex
from pathlib import Path
from platform import system

from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import SandboxedPromptRequest
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.registry import agent_descriptor
from stackops.scripts.python.helpers.helpers_agents.agents_sandbox import resolve_sandbox_access
from stackops.scripts.python.helpers.helpers_agents.agents_shell import quote_for_shell
from stackops.scripts.python.helpers.helpers_agents.reasoning_capabilities import normalize_reasoning_effort
from stackops.utils.sandbox.containers import container_path
from stackops.utils.sandbox.launch import build_sandbox_command, validate_sandbox_options
from stackops.utils.sandbox.options import SandboxBackend, SandboxOptions
from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS, ReasoningEffort


def validate_prompt_sandbox(*, agent: AGENTS, options: SandboxOptions) -> None:
    validate_sandbox_options(options)
    if options.backend == SandboxBackend.NONE:
        return
    sandbox_requirement = agent_descriptor(agent=agent).sandbox_requirement
    if sandbox_requirement is not None:
        sandbox_requirement(options.backend in (SandboxBackend.DOCKER, SandboxBackend.PODMAN))


def build_sandboxed_prompt_script(
    *,
    agent: AGENTS,
    prompt_file: Path,
    reasoning_effort: ReasoningEffort | None,
    options: SandboxOptions,
) -> str:
    validate_prompt_sandbox(agent=agent, options=options)
    is_windows = system() == "Windows"
    container = options.backend in (SandboxBackend.DOCKER, SandboxBackend.PODMAN)
    descriptor = agent_descriptor(agent=agent)
    reasoning = normalize_reasoning_effort(agent=agent, reasoning_effort=reasoning_effort)
    access = resolve_sandbox_access(agent=agent)
    input_paths: list[Path] = []
    prompt_text = ""
    prompt_argument = ""
    match descriptor.sandboxed_prompt_delivery:
        case "file":
            input_paths.append(prompt_file)
            prompt_argument = container_path(prompt_file, is_windows=is_windows) if container else str(prompt_file)
        case "text":
            prompt_text = prompt_file.read_text(encoding="utf-8")
        case "stdin":
            pass

    plan = descriptor.sandboxed_prompt(
        SandboxedPromptRequest(
            prompt_text=prompt_text,
            prompt_argument=prompt_argument,
            reasoning_effort=reasoning,
            backend=options.backend,
            container=container,
            is_windows=is_windows,
            access=access,
        )
    )
    wrapped = build_sandbox_command(
        command=plan.command, options=options, directory=Path.cwd(), access=plan.access,
        read_only_paths=(*input_paths, *plan.input_paths), interactive=False,
    )
    if is_windows:
        script = "& " + " ".join(quote_for_shell(argument, is_windows=True) for argument in wrapped)
    else:
        script = shlex.join(wrapped)
    if descriptor.sandboxed_prompt_delivery == "stdin":
        prompt_path = quote_for_shell(str(prompt_file), is_windows=is_windows)
        script = f"""Get-Content -Raw {prompt_path} | {script}""" if is_windows else f"""{script} < {prompt_path}"""
    if plan.output_filter is not None:
        if is_windows:
            output_filter = "& " + " ".join(quote_for_shell(argument, is_windows=True) for argument in plan.output_filter)
            script = f"""& {{ {script}; $global:stackopsSandboxExitCode = $LASTEXITCODE }} | {output_filter}
exit $global:stackopsSandboxExitCode"""
        else:
            script = f"""set -o pipefail; {script} | {shlex.join(plan.output_filter)}"""
    return script
