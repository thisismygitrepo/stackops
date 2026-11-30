from pathlib import Path
from platform import system
from sys import executable as python_executable
from typing import cast

import stackops.scripts.python.helpers.helpers_agents.agents_shell as agent_shell
from stackops.scripts.python.helpers.helpers_agents.constants import CODEX_EXEC_PERMISSION_ARGS
from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS, PROVIDER, ReasoningEffort
from stackops.utils.sandbox.options import SandboxBackend, SandboxOptions
from stackops.scripts.python.helpers.helpers_agents.reasoning_capabilities import copilot_reasoning_args, normalize_reasoning_effort
from stackops.scripts.python.helpers.helpers_agents.agents_run_types import PROMPTS_SOURCE


def _format_shell_args(values: list[str], *, is_windows: bool) -> str:
    if len(values) == 0:
        return ""
    return " " + " ".join(agent_shell.quote_for_shell(value, is_windows=is_windows) for value in values)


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


def _build_codex_reasoning_arg(reasoning_effort: ReasoningEffort | None, is_windows: bool) -> str:
    if reasoning_effort is None:
        return ""
    config_value = agent_shell.quote_for_shell(f'model_reasoning_effort="{reasoning_effort}"', is_windows=is_windows)
    return f" -c {config_value}"


def _build_pi_thinking_arg(reasoning_effort: ReasoningEffort | None, is_windows: bool) -> str:
    if reasoning_effort is None:
        return ""
    if reasoning_effort == "none":
        thinking_level = "off"
    else:
        thinking_level = reasoning_effort
    return f" --thinking {agent_shell.quote_for_shell(thinking_level, is_windows=is_windows)}"


def _build_copilot_reasoning_arg(reasoning_effort: ReasoningEffort | None, is_windows: bool) -> str:
    copilot_reasoning = copilot_reasoning_args(reasoning_effort=reasoning_effort)
    if len(copilot_reasoning) == 0:
        return ""
    return f" {copilot_reasoning[0]} {agent_shell.quote_for_shell(copilot_reasoning[1], is_windows=is_windows)}"


def _build_oz_model_arg(model: str | None, is_windows: bool) -> str:
    if model is None:
        return ""
    return f" --model {agent_shell.quote_for_shell(model, is_windows=is_windows)}"


def _build_oz_mcp_args(repo_root: Path | None, is_windows: bool) -> str:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import resolve_oz_mcp_config_paths

    mcp_paths = resolve_oz_mcp_config_paths(repo_root=repo_root, home_dir=Path.home())
    args: list[str] = []
    for mcp_path in mcp_paths:
        args.extend(["--mcp", str(mcp_path)])
    return _format_shell_args(args, is_windows=is_windows)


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
    agent_cli = cast(str, agent)
    normalized_reasoning_effort = normalize_reasoning_effort(agent=agent, reasoning_effort=reasoning_effort)

    if resolved_is_windows:
        prompt_content_expr = f"(Get-Content -Raw {prompt_file_q})"
    else:
        prompt_content_expr = f'"$(cat {prompt_file_q})"'

    match agent:
        case "agy":
            return f"{agent_cli} --print --dangerously-skip-permissions {prompt_content_expr}"
        case "copilot":
            model_arg = ""
            if model is not None:
                model_arg = f" --model {agent_shell.quote_for_shell(model, is_windows=resolved_is_windows)}"
            reasoning_arg = _build_copilot_reasoning_arg(reasoning_effort=normalized_reasoning_effort, is_windows=resolved_is_windows)
            return f"{agent_cli}{model_arg}{reasoning_arg} -p {prompt_content_expr} --yolo"
        case "codex":
            permission_args = _format_shell_args(list(CODEX_EXEC_PERMISSION_ARGS), is_windows=resolved_is_windows)
            model_arg = ""
            if model is not None:
                model_arg = f" --model {agent_shell.quote_for_shell(model, is_windows=resolved_is_windows)}"
            reasoning_arg = _build_codex_reasoning_arg(reasoning_effort=normalized_reasoning_effort, is_windows=resolved_is_windows)
            if resolved_is_windows:
                return f"""Get-Content -Raw {prompt_file_q} | {agent_cli} exec{permission_args}{model_arg}{reasoning_arg} -"""
            return f"""{agent_cli} exec{permission_args}{model_arg}{reasoning_arg} - < {prompt_file_q}"""
        case "forge":
            return f"{agent_cli} -p {prompt_content_expr}"
        case "deepseek":
            from stackops.scripts.python.helpers.helpers_agents.deepseek_launch import (
                build_deepseek_command, deepseek_patch_paths, render_deepseek_prompt_command,
            )

            if model is not None or provider is not None:
                raise ValueError("DeepSeek selects its model and provider through settings.yaml or its web interface; CLI overrides are unsupported.")
            command = build_deepseek_command(
                profile="headless", patch_paths=deepseek_patch_paths(directory=Path.cwd()), container=False, is_windows=resolved_is_windows
            )
            return render_deepseek_prompt_command(command=command, prompt_file=prompt_file, is_windows=resolved_is_windows)
        case "crush":
            return f"{agent_cli} run {prompt_file_q}"
        case "claude":
            return f"{agent_cli} -p {prompt_content_expr}"
        case "cortex":
            from stackops.scripts.python.helpers.helpers_agents.cortex_launch import build_cortex_command, render_cortex_prompt_command

            command = build_cortex_command(
                model=model, provider=provider, reasoning_effort=normalized_reasoning_effort,
                directory=Path.cwd(),
            )
            return render_cortex_prompt_command(command=command, prompt_file=prompt_file, is_windows=resolved_is_windows)
        case "qwen":
            return f"{agent_cli} --yolo --prompt {prompt_file_q}"
        case "q":
            return f"{agent_cli} chat {prompt_content_expr}"
        case "opencode":
            return f"{agent_cli} run {prompt_content_expr}"
        case "kilocode":
            return f"{agent_cli} {prompt_content_expr}"
        case "cline":
            from stackops.scripts.python.helpers.helpers_agents.mcp_install import resolve_agent_launch_prefix

            repo_root = _resolve_current_repo_root()
            agent_launch_prefix = resolve_agent_launch_prefix(agent=agent, repo_root=repo_root)
            agent_launch_prefix_q = _format_shell_args(agent_launch_prefix, is_windows=resolved_is_windows)
            return f"{agent_cli}{agent_launch_prefix_q} --yolo {prompt_content_expr}"
        case "auggie":
            return f"{agent_cli} --print {prompt_content_expr}"
        case "oz":
            model_arg = _build_oz_model_arg(model=model, is_windows=resolved_is_windows)
            repo_root = _resolve_current_repo_root()
            mcp_arg = _build_oz_mcp_args(repo_root=repo_root, is_windows=resolved_is_windows)
            return f"{agent_cli} agent run{model_arg}{mcp_arg} --prompt {prompt_content_expr}"
        case "droid":
            return f"{agent_cli} exec -f {prompt_file_q}"
        case "muse":
            if provider is not None:
                raise ValueError("Muse Code only talks to the Meta provider; --provider is unsupported.")
            model_arg = ""
            if model is not None:
                model_arg = f" --model {agent_shell.quote_for_shell(model, is_windows=resolved_is_windows)}"
            reasoning_arg = ""
            if normalized_reasoning_effort is not None:
                reasoning_arg = f" --reasoning-effort {agent_shell.quote_for_shell(normalized_reasoning_effort, is_windows=resolved_is_windows)}"
            return f"{agent_cli} exec --yolo{model_arg}{reasoning_arg} --prompt-file {prompt_file_q}"
        case "maki":
            from stackops.scripts.python.helpers.helpers_agents.maki_launch import build_maki_command, render_maki_prompt_command

            command = build_maki_command(model=model, provider=provider)
            return render_maki_prompt_command(command=command, prompt_file=prompt_file, is_windows=resolved_is_windows)
        case "prime-agent":
            from stackops.scripts.python.helpers.helpers_agents.prime_agent_launch import build_prime_agent_command, render_prime_agent_prompt_command

            command = build_prime_agent_command(model=model, provider=provider, reasoning_effort=normalized_reasoning_effort)
            return render_prime_agent_prompt_command(command=command, prompt_file=prompt_file, is_windows=resolved_is_windows)
        case "jcode":
            from stackops.scripts.python.helpers.helpers_agents.jcode_launch import build_jcode_command, render_jcode_prompt_command

            command = build_jcode_command(model=model, provider=provider, headless=True)
            return render_jcode_prompt_command(command=command, prompt_file=prompt_file, is_windows=resolved_is_windows)
        case "pi":
            provider_arg = ""
            if provider is not None:
                provider_arg = f" --provider {agent_shell.quote_for_shell(provider, is_windows=resolved_is_windows)}"
            model_arg = ""
            if model is not None:
                model_arg = f" --model {agent_shell.quote_for_shell(model, is_windows=resolved_is_windows)}"
            thinking_arg = _build_pi_thinking_arg(reasoning_effort=normalized_reasoning_effort, is_windows=resolved_is_windows)
            pi_command = f"{agent_cli} --mode json{provider_arg}{model_arg}{thinking_arg} -p {prompt_content_expr}"
            monitor_path = Path(__file__).with_name("agents_run_pi_monitor.py")
            monitor_invocation = (
                f"{agent_shell.quote_for_shell(python_executable, is_windows=resolved_is_windows)} "
                f"{agent_shell.quote_for_shell(str(monitor_path), is_windows=resolved_is_windows)}"
            )
            if resolved_is_windows:
                return f"{pi_command} | {monitor_invocation}"
            return f"set -o pipefail; {pi_command} | {monitor_invocation}"
        case "cursor-agent":
            return f"{agent_cli} -p {prompt_content_expr} --output-format text"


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
