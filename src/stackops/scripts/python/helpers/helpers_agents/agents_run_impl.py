from pathlib import Path
from platform import system

import stackops.scripts.python.helpers.helpers_agents.agents_shell as agent_shell
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import HeadlessRequest
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.registry import agent_descriptor
from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS, PROVIDER, ReasoningEffort
from stackops.utils.sandbox.options import SandboxBackend, SandboxOptions
from stackops.scripts.python.helpers.helpers_agents.reasoning_capabilities import normalize_reasoning_effort
from stackops.scripts.python.helpers.helpers_agents.agents_run_types import PROMPTS_SOURCE


def make_prompt_file(prompt: str, context: str, skill_reference: str | None) -> Path:
    from stackops.utils.accessories import randstr

    prompt_file = Path.home().joinpath("tmp_results", "tmp_files", "agents", f"run_prompt_{randstr()}.md")
    prompt_file.parent.mkdir(parents=True, exist_ok=True)
    sections = [f"# Context\n{context}"]
    if skill_reference is not None:
        sections.append(f"# Skill\n{skill_reference}")
    sections.append(f"# Prompt\n{prompt}")
    prompt_file.write_text("\n\n".join(sections) + "\n", encoding="utf-8")
    return prompt_file


def _print_prompt_file_preview(prompt_file: Path) -> None:
    from rich.console import Console
    from rich.panel import Panel
    from rich.syntax import Syntax

    payload = prompt_file.read_text(encoding="utf-8")
    console = Console()
    console.print(
        Panel(
            Syntax(code=payload, lexer="markdown", word_wrap=True),
            title=f"📄 Prompt file @ {prompt_file}",
            subtitle="Prompt + context sent to agent",
        ),
    )


def _resolve_current_repo_root() -> Path | None:
    from stackops.utils.repos.project import resolve_project_root

    return resolve_project_root(current_dir=Path.cwd())


def build_agent_command(
    agent: AGENTS,
    prompt_file: Path,
    reasoning_effort: ReasoningEffort | None,
    *,
    model: str | None = None,
    provider: PROVIDER | None = None,
    is_windows: bool | None = None,
) -> str:
    resolved_is_windows = system() == "Windows" if is_windows is None else is_windows
    prompt_file_q = agent_shell.quote_for_shell(str(prompt_file), is_windows=resolved_is_windows)
    return agent_descriptor(agent=agent).headless_command(
        HeadlessRequest(
            prompt_file=prompt_file,
            prompt_file_q=prompt_file_q,
            prompt_content_expr=f"(Get-Content -Raw {prompt_file_q})" if resolved_is_windows else f'"$(cat {prompt_file_q})"',
            reasoning_effort=normalize_reasoning_effort(agent=agent, reasoning_effort=reasoning_effort),
            model=model,
            provider=provider,
            is_windows=resolved_is_windows,
        )
    )


def run(
    prompt: str | None,
    agent: AGENTS,
    interactive: bool,
    non_interactive: bool,
    reasoning_effort: ReasoningEffort | None,
    context: str | None,
    context_path: str | None,
    prompts_yaml_path: str | None,
    context_name: str | None,
    group: str | None,
    skill: str | None,
    source: PROMPTS_SOURCE,
    edit: bool,
    show_prompts_yaml_format: bool,
    working_directory: Path | None,
    sandbox_options: SandboxOptions,
    t3: bool,
    model: str | None,
) -> None:
    import sys
    from contextlib import nullcontext, redirect_stdout

    from stackops.scripts.python.helpers.helpers_agents.agents_run_sandbox import validate_prompt_sandbox
    from stackops.scripts.python.helpers.helpers_agents.agents_edit_source import choose_edit_source
    from stackops.scripts.python.helpers.helpers_agents.agents_run_context import (
        edit_prompts_yaml,
        ensure_prompts_yaml_exists,
        prompts_yaml_format_explanation,
        resolve_context,
        resolve_prompts_yaml_paths,
    )

    if non_interactive and (interactive or edit):
        raise ValueError("--non-interactive cannot be combined with --interactive or --edit.")
    if non_interactive and skill == "":
        raise ValueError("Pass an explicit --skill name when running non-interactively.")
    if interactive:
        from stackops.scripts.python.helpers.helpers_agents.agents_run_interactive import validate_interactive_prompt_agent

        validate_interactive_prompt_agent(agent=agent)
    validate_prompt_sandbox(agent=agent, options=sandbox_options)
    from stackops.scripts.python.helpers.helpers_agents.agents_t3_launch import T3LaunchTarget, resolve_t3_launch_target

    if model is not None and not t3:
        raise ValueError("--model is only used with --t3.")
    t3_target: T3LaunchTarget | None = None
    if t3:
        if interactive or sandbox_options.backend != SandboxBackend.NONE:
            raise ValueError("--t3 launches the prompt in T3 Code, so it cannot be combined with --interactive or --sandbox.")
        t3_target = resolve_t3_launch_target(agent=agent, host="local", provider=None, model=model, reasoning_effort=reasoning_effort)
    if edit or show_prompts_yaml_format:
        yaml_locations: list[tuple[str, Path]] = resolve_prompts_yaml_paths(prompts_yaml_path=prompts_yaml_path, source=source)
        if edit and prompts_yaml_path is None and source in ("all", "a"):
            source, selected_yaml_path = choose_edit_source(locations=yaml_locations)
            yaml_locations = [(source, selected_yaml_path)]
            if source == "workspace":
                prompts_yaml_path = str(selected_yaml_path)
        if edit:
            created_yaml_paths: list[Path] = []
            for location_name, yaml_path in yaml_locations:
                should_create = _should_scaffold_prompts_yaml(location_name=location_name, prompts_yaml_path=prompts_yaml_path, source=source)
                if should_create and ensure_prompts_yaml_exists(yaml_path=yaml_path):
                    created_yaml_paths.append(yaml_path)
            if len(created_yaml_paths) > 0:
                import typer

                for created_yaml_path in created_yaml_paths:
                    typer.echo(f"Created prompts YAML template at: {created_yaml_path}")
            editable_locations = [(name, path) for name, path in yaml_locations if path.exists() and path.is_file()]
            for _, yaml_path in editable_locations:
                edit_prompts_yaml(yaml_path=yaml_path)
        if show_prompts_yaml_format:
            import typer

            typer.echo(prompts_yaml_format_explanation(yaml_paths=yaml_locations))
    has_explicit_context = context is not None or context_path is not None or context_name is not None
    if (edit or show_prompts_yaml_format) and prompt is None and not has_explicit_context:
        return
    from stackops.scripts.python.helpers.helpers_agents.agents_run_skill import (
        render_agent_skill_reference,
        resolve_run_skill_name,
    )

    skill_name = resolve_run_skill_name(skill=skill)
    skill_reference = None if skill_name is None else render_agent_skill_reference(skill_name=skill_name)
    with redirect_stdout(sys.stderr) if non_interactive else nullcontext():
        resolved_context = resolve_context(
            context=context,
            context_path=context_path,
            prompts_yaml_path=prompts_yaml_path,
            context_name=context_name,
            group=group,
            source=source,
            allow_selection=not non_interactive,
        )
    prompt_text = prompt if prompt is not None else ""
    if non_interactive and not (prompt_text.strip() or resolved_context.strip() or skill_reference):
        raise ValueError("Provide prompt text or explicit context when running non-interactively.")
    prompt_file = make_prompt_file(prompt=prompt_text, context=resolved_context, skill_reference=skill_reference)
    if non_interactive:
        with redirect_stdout(sys.stderr):
            _print_prompt_file_preview(prompt_file=prompt_file)
    else:
        _print_prompt_file_preview(prompt_file=prompt_file)
    if t3_target is not None:
        from stackops.scripts.python.helpers.helpers_agents.agents_t3_launch import T3GeneratedTitle, T3ThreadRequest, launch_t3_threads

        repo_root = _resolve_current_repo_root()
        workspace_root = working_directory if working_directory is not None else repo_root if repo_root is not None else Path.cwd()
        launch_t3_threads(
            workspace_root=workspace_root.resolve(),
            requests=[T3ThreadRequest(title=T3GeneratedTitle(), message=prompt_file.read_text(encoding="utf-8"))],
            target=t3_target,
        )
        return
    if interactive:
        from stackops.scripts.python.helpers.helpers_agents.agents_run_interactive_script import build_interactive_prompt_script

        command_line = build_interactive_prompt_script(
            agent=agent, prompt_file=prompt_file, reasoning_effort=reasoning_effort, options=sandbox_options,
        )
    elif sandbox_options.backend == SandboxBackend.NONE:
        command_line = build_agent_command(agent=agent, prompt_file=prompt_file, reasoning_effort=reasoning_effort)
    else:
        from stackops.scripts.python.helpers.helpers_agents.agents_run_sandbox import build_sandboxed_prompt_script

        command_line = build_sandboxed_prompt_script(
            agent=agent, prompt_file=prompt_file, reasoning_effort=reasoning_effort, options=sandbox_options,
        )
    if working_directory is not None:
        command_line = agent_shell.render_command_in_directory(command=command_line, directory=working_directory)

    from stackops.utils.code import exit_then_run_shell_script
    exit_then_run_shell_script(script=command_line, strict=False)



def _should_scaffold_prompts_yaml(*, location_name: str, prompts_yaml_path: str | None, source: PROMPTS_SOURCE) -> bool:
    if prompts_yaml_path is not None:
        return True
    match source:
        case "all" | "a" | "workspace" | "w":
            return location_name == "workspace"
        case "user" | "u":
            return location_name == "user"
        case "library" | "l":
            return False
