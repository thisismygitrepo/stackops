"""Agents management commands - lazy loading subcommands."""

from stackops.utils.cli_utils.standard_streams import use_utf8_standard_streams
from stackops.utils.schemas.config.migration_until_2028_01_json_to_yaml import migrate_stackops_config_json_to_yaml
from stackops.utils.source_of_truth import DOTFILES_STACKOPS_CONFIG_PATH
import shutil
from collections.abc import Callable, Generator
from contextlib import chdir, contextmanager
from pathlib import Path
from typing import Annotated, Final, Literal, TypeAlias, cast, get_args, override

import typer
from typer.core import TyperGroup

from stackops.scripts.python.helpers.helpers_agents.agents_run_types import PROMPTS_SOURCE
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_CATALOG_SOURCE
from stackops.utils.cli_utils.alias_markers import apply_alias_markers
from stackops.utils.cli_utils.interaction import configure_interaction, is_interactive, require_interactive
from stackops.utils.sandbox.options import SandboxBackend, SandboxSync
from stackops.utils.default_agent import DEFAULT_AGENT_HELP, resolve_agent
from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS, CONFIG_AGENTS, CONFIG_AGENT_VALUES, ReasoningEffort

_MCP_INSTALL_SCOPE: TypeAlias = Literal["workspace", "w", "user", "u"]
_SKILL_INSTALL_SCOPE: TypeAlias = Literal["workspace", "w", "user", "u"]
_SKILL_INSTALL_BACKEND: TypeAlias = Literal["bunx", "npx", "stackops", "s"]
_HEADROOM_AGENT: TypeAlias = Literal["codex", "copilot"]
_INTERACTIVE_CANONICAL_AGENT: TypeAlias = Literal["codex", "copilot", "cortex", "pi", "opencode", "omp", "deepseek", "maki", "prime-agent", "jcode"]

_ASK_REASONING_HELP: Final[str] = "Reasoning effort for codex, copilot, cortex, muse, pi, and prime-agent agents. Unsupported agents ignore it and use their default."
_AGENT_VALUES: Final[tuple[AGENTS, ...]] = cast(tuple[AGENTS, ...], get_args(AGENTS))
_INIT_CONFIG_ALL_AGENTS: Final[str] = "all"
INTERACTIVE_AGENT: TypeAlias = Literal[
    "codex", "x", "copilot", "c", "cortex", "pi", "p", "opencode", "oc", "omp", "o", "deepseek", "dsh", "maki", "prime-agent", "pa", "jcode", "j"
]
_CAVEMAN_INITIAL_PROMPT: Final[str] = "Use $megacave for this entire session."
_HEADROOM_COMMAND: Final[str] = "headroom"
_HEADROOM_AGENTS: Final[tuple[_HEADROOM_AGENT, ...]] = ("codex", "copilot")
_INTERACTIVE_AGENT_ALIASES: Final[dict[INTERACTIVE_AGENT, _INTERACTIVE_CANONICAL_AGENT]] = {
    "codex": "codex",
    "x": "codex",
    "copilot": "copilot",
    "c": "copilot",
    "cortex": "cortex",
    "pi": "pi",
    "p": "pi",
    "opencode": "opencode",
    "oc": "opencode",
    "omp": "omp",
    "o": "omp",
    "deepseek": "deepseek",
    "dsh": "deepseek",
    "maki": "maki",
    "prime-agent": "prime-agent",
    "pa": "prime-agent",
    "jcode": "jcode",
    "j": "jcode",
}
_INIT_CONFIG_AGENT_HELP: Final[str] = (
    f"AI agents to configure (comma-separated). Pass '{_INIT_CONFIG_ALL_AGENTS}' to configure all of them. "
    f"{','.join(CONFIG_AGENT_VALUES)}"
)
_AGENTS_COMMAND_PANEL_ORDER: Final[tuple[str, ...]] = (
    "add-mcp",
    "add-skill",
    "init",
    "config",
    "doctor",
    "status",
    "reset",
    "browser",
    "computer",
    "second-brain",
    "local",
    "run-prompt",
    "run-interactive",
    "ask",
    "iter",
)


class _PanelOrderedAgentsGroup(TyperGroup):
    @override
    def list_commands(self, ctx: object) -> list[str]:
        declared_positions = {name: position for position, name in enumerate(_AGENTS_COMMAND_PANEL_ORDER)}
        return sorted(self.commands, key=lambda name: declared_positions.get(name, len(declared_positions)))


_NESTED_APP_CONTEXT: Final[dict[str, object]] = {
    "allow_extra_args": True,
    "allow_interspersed_args": False,
    "ignore_unknown_options": True,
    "help_option_names": [],
}


def _run_nested_app(ctx: typer.Context, app_factory: Callable[[], typer.Typer]) -> None:
    nested_app = apply_alias_markers(app_factory())
    if ctx.command.help is not None:
        nested_app.info.help = ctx.command.help
    nested_result: object = nested_app(ctx.args, prog_name=ctx.command_path, standalone_mode=False)
    if isinstance(nested_result, int):
        raise typer.Exit(code=nested_result)


def browser_group(ctx: typer.Context) -> None:
    from stackops.scripts.python.agents_browser import get_app as get_browser_app

    _run_nested_app(ctx, get_browser_app)


def computer_group(ctx: typer.Context) -> None:
    from stackops.scripts.python.agents_computer import get_app as get_computer_app

    _run_nested_app(ctx, get_computer_app)


def iter_group(ctx: typer.Context) -> None:
    from stackops.scripts.python.agents_iter import get_app as get_iter_app

    _run_nested_app(ctx, get_iter_app)


def second_brain_group(ctx: typer.Context) -> None:
    from stackops.scripts.python.agents_second_brain import get_app as get_second_brain_app

    _run_nested_app(ctx, get_second_brain_app)


def local_group(ctx: typer.Context) -> None:
    from stackops.scripts.python.agents_local import get_app as get_local_app

    _run_nested_app(ctx, get_local_app)


def config_files_group(ctx: typer.Context) -> None:
    from stackops.scripts.python.agents_config_files import get_app as get_config_files_app

    _run_nested_app(ctx, get_config_files_app)


@contextmanager
def _agent_working_directory(*, second_brain: bool) -> Generator[Path | None, None, None]:
    if not second_brain:
        yield None
        return
    second_brain_root = Path.home().joinpath("code", "agents", "second-brain")
    if not second_brain_root.is_dir():
        raise ValueError(f"Second Brain directory is not available: {second_brain_root}")
    with chdir(second_brain_root):
        yield second_brain_root


def _parse_init_config_agents(*, raw_value: str) -> tuple[CONFIG_AGENTS, ...]:
    parts = [part.strip() for part in raw_value.split(",")]
    if any(part == "" for part in parts):
        raise ValueError("Agent names must be a comma-separated list without empty entries")
    if _INIT_CONFIG_ALL_AGENTS in parts:
        if len(parts) != 1:
            raise ValueError("Do not mix 'all' with specific agent names")
        return CONFIG_AGENT_VALUES

    resolved_agents: list[CONFIG_AGENTS] = []
    seen_agents: set[str] = set()
    for part in parts:
        if part not in CONFIG_AGENT_VALUES:
            raise ValueError(f"Unsupported agent: {part}. Supported agents: all, {', '.join(CONFIG_AGENT_VALUES)}")
        if part in seen_agents:
            continue
        seen_agents.add(part)
        resolved_agents.append(part)
    return tuple(resolved_agents)


def init_config(
    agent: Annotated[str, typer.Argument(help=_INIT_CONFIG_AGENT_HELP)],
    root: Annotated[
        str | None,
        typer.Option("--root", "-R", help="Root directory of the repository to initialize AI configs in. Defaults to current directory."),
    ] = None,
    no_add_config: Annotated[
        bool,
        typer.Option("--no-add-config", "-c", help="Skip private agent config files/directories."),
    ] = False,
    no_add_instructions: Annotated[
        bool,
        typer.Option("--no-add-instructions", "-i", help="Skip agent instruction files (e.g. AGENTS.md)."),
    ] = False,
    no_agent_ops_skill: Annotated[
        bool,
        typer.Option("--no-agent-ops-skill", "-a", help="Skip the latest bundled Agent-Ops skill."),
    ] = False,
    add_scripts: Annotated[bool, typer.Option("--include-scripts", "-s", help="Create shared .ai and scripts/type_checking scaffold")] = False,
    add_vscode_tasks: Annotated[bool, typer.Option("--add-vscode-tasks", "-l", help="Add VS Code lint/type-check task only")] = False,
    add_to_gitignore: Annotated[
        bool, typer.Option("--add-gitignore", "-g", help="Track all files touched by init and add them to .gitignore")
    ] = False,
) -> None:
    """Initialize AI configurations, set supported OpenRouter ZDR controls, and report account enforcement requirements."""
    from stackops.scripts.python.helpers.helpers_agents.agents_impl import init_config as impl

    try:
        resolved = _parse_init_config_agents(raw_value=agent)

        impl(
            root=root,
            frameworks=resolved,
            include_common=add_scripts,
            add_all_configs_to_gitignore=add_to_gitignore,
            add_lint_task=add_vscode_tasks,
            add_config=not no_add_config,
            add_instructions=not no_add_instructions,
            add_agent_ops_skill=not no_agent_ops_skill,
        )
    except ValueError as e:
        raise typer.BadParameter(str(e)) from e


def add_mcp(
    requested_mcp_servers: Annotated[
        str | None, typer.Argument(help="MCP server names to resolve from StackOps catalogs (comma-separated).")
    ] = None,
    agents: Annotated[
        str, typer.Option("--agent", "-a", help=f"AI agents to configure (comma-separated), default is all supporting the selected scope. {','.join(get_args(AGENTS))}")
    ] = "",
    scope: Annotated[
        _MCP_INSTALL_SCOPE, typer.Option("--scope", "-s", help="Install MCP entries into workspace/w or user/u agent configuration.")
    ] = "workspace",
    source: Annotated[MCP_CATALOG_SOURCE, typer.Option(..., "--source", "-S", help="Source to resolve or edit MCP catalog files when --custom-path is not provided.")] = "all",
    custom_path: Annotated[
        Path | None, typer.Option("--custom-path", "-p", help="Explicit MCP catalog file instead of --source.")
    ] = None,
    edit: Annotated[
        bool,
        typer.Option(
            ...,
            "--edit",
            "-e",
            help="Edit MCP catalogs (default editor preferred, nano fallback). Choose one source interactively unless --source or --custom-path specifies it. If no MCP names are provided, exits after editing.",
        ),
    ] = False,
    list_names: Annotated[bool, typer.Option("--list", "-l", help="List available MCP catalog names without installing.")] = False,
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print the --list catalog names as JSON.")] = False,
) -> None:
    """Install MCP servers from StackOps catalogs or edit those catalogs."""
    if json_output and not list_names:
        raise typer.BadParameter("--json requires --list")
    if list_names:
        if edit or requested_mcp_servers is not None:
            raise typer.BadParameter("--list cannot be combined with names or --edit")
        from stackops.scripts.python.helpers.helpers_agents.mcp_catalog import collect_available_mcp_names, resolve_mcp_catalog_locations
        from stackops.scripts.python.helpers.helpers_agents.agents_json import emit_agent_json

        try:
            names = collect_available_mcp_names(locations=resolve_mcp_catalog_locations(source=source, custom_path=custom_path))
        except ValueError as error:
            raise typer.BadParameter(str(error)) from error
        if json_output:
            emit_agent_json(names)
        else:
            typer.echo("\n".join(names))
        return
    if edit or requested_mcp_servers is None:
        require_interactive("Editing MCP catalogs or choosing names; supply MCP names or use --list --json")
    try:
        from stackops.scripts.python.helpers.helpers_agents.agents_mcp_impl import add_mcp as impl

        impl(
            requested_mcp_servers=requested_mcp_servers, agents=agents, scope="workspace" if scope in ("workspace", "w") else "user", source=source,
            custom_path=custom_path, edit=edit, report=typer.echo,
        )
    except ValueError as e:
        raise typer.BadParameter(str(e)) from e


def _resolve_interactive_agent(agent: INTERACTIVE_AGENT | None) -> _INTERACTIVE_CANONICAL_AGENT:
    if agent is not None:
        return _INTERACTIVE_AGENT_ALIASES[agent]
    default_agent = resolve_agent(agent=None)
    canonical_agents = cast(tuple[_INTERACTIVE_CANONICAL_AGENT, ...], get_args(_INTERACTIVE_CANONICAL_AGENT))
    if default_agent not in canonical_agents:
        raise ValueError(f"""Default agent '{default_agent}' is not supported by run-interactive. Pass --agent with one of: {", ".join(canonical_agents)}.""")
    return cast(_INTERACTIVE_CANONICAL_AGENT, default_agent)


def _interactive_agent_command(agent: _INTERACTIVE_CANONICAL_AGENT, initial_prompt: str | None) -> list[str]:
    match agent:
        case "codex":
            command = ["codex", "--dangerously-bypass-approvals-and-sandbox"]
            if initial_prompt is not None:
                command.append(initial_prompt)
            return command
        case "copilot":
            command = ["copilot", "--yolo"]
            if initial_prompt is not None:
                command.extend(["--interactive", initial_prompt])
            return command
        case "cortex":
            from stackops.scripts.python.helpers.helpers_agents.cortex_launch import build_cortex_command

            command = build_cortex_command(model=None, provider=None, reasoning_effort=None, directory=Path.cwd())
            if initial_prompt is not None:
                command.extend(["--", initial_prompt])
            return command
        case "pi":
            command = ["pi"]
            if initial_prompt is not None:
                command.append(initial_prompt)
            return command
        case "opencode":
            command = ["opencode"]
            if initial_prompt is not None:
                command.extend(["--prompt", initial_prompt])
            return command
        case "omp":
            command = ["omp"]
            if initial_prompt is not None:
                command.append(initial_prompt)
            return command
        case "maki":
            from stackops.scripts.python.helpers.helpers_agents.maki_launch import build_maki_command

            command = build_maki_command(model=None, provider=None)
            if initial_prompt is not None:
                command.extend(["--", initial_prompt])
            return command
        case "prime-agent":
            command = ["prime-agent"]
            if initial_prompt is not None:
                command.extend(["--", initial_prompt])
            return command
        case "jcode":
            if initial_prompt is not None:
                raise ValueError("jcode's terminal interface does not accept an initial CLI prompt; enter it in the session instead of passing prompt text or --caveman.")
            return ["jcode"]
        case "deepseek":
            from stackops.scripts.python.helpers.helpers_agents.deepseek_launch import build_deepseek_command, deepseek_patch_paths

            if initial_prompt is not None:
                raise ValueError("DeepSeek's web interface does not accept an initial CLI prompt; enter it in the web session instead of passing prompt text or --caveman.")
            return build_deepseek_command(
                profile="web", patch_paths=deepseek_patch_paths(directory=Path.cwd()), container=False, is_windows=False
            )
        case _:
            raise ValueError(f"Unsupported interactive agent: {agent}")


def _apply_headroom(command: list[str], agent: str, headroom: bool) -> list[str]:
    if headroom:
        resolved_headroom = shutil.which(_HEADROOM_COMMAND)
        if resolved_headroom is None:
            raise ValueError("Required command not found: headroom. Install headroom or run without --headroom.")
        if agent not in _HEADROOM_AGENTS:
            supported_agents = ", ".join(_HEADROOM_AGENTS)
            raise ValueError(f"headroom does not support {agent}. Supported agents: {supported_agents}.")
        passthrough_args = command[1:]
        return [resolved_headroom, "wrap", agent, "--", *passthrough_args]
    return command


def run_interactive(
    prompt: Annotated[
        list[str],
        typer.Argument(
            default_factory=list,
            help="Initial prompt text for the session. Use -- before the prompt to pass option-looking text as prompt content.",
        ),
    ],
    agent: Annotated[
        INTERACTIVE_AGENT | None,
        typer.Option(
            ..., "--agent", "-a",
            help=f"Agent to launch: codex/x, copilot/c, cortex, pi/p, opencode/oc, omp/o, maki, prime-agent/pa, jcode/j, or deepseek/dsh (web interface). {DEFAULT_AGENT_HELP}",
        ),
    ] = None,
    second_brain: Annotated[
        bool,
        typer.Option(..., "--second-brain", "-b", help="Run from the Second Brain repository."),
    ] = False,
    caveman: Annotated[
        bool,
        typer.Option(..., "--caveman", "-c", help="Start the session with megacave Wenyan compression. Prepended to any prompt text."),
    ] = False,
    headroom: Annotated[
        bool,
        typer.Option(..., "--headroom", "-H", help="Launch the session through headroom."),
    ] = False,
    followup: Annotated[
        bool,
        typer.Option(..., "--followup", "-f", help="Choose a session recorded in Second Brain update.csv files."),
    ] = False,
    fork: Annotated[
        bool,
        typer.Option(..., "--fork", "-F", help="Fork the selected follow-up into a new session instead of resuming it."),
    ] = False,
    sandbox: Annotated[
        SandboxBackend,
        typer.Option(
            "--sandbox", "-S",
            help=(
                "Sandbox provider (default: none). Docker/Podman/OpenShell need Linux containers and --sandbox-image; "
                "OpenShell uses a project snapshot, image configuration and registered providers on a configured gateway; "
                "bwrap provides Linux write isolation with host reads/network allowed; ai-jail supports Linux/macOS (Windows via WSL2); "
                "srt needs --sandbox-settings (native Windows is alpha and requires a native .exe agent)."
            ),
        ),
    ] = SandboxBackend.NONE,
    sandbox_image: Annotated[
        str | None,
        typer.Option(
            "--sandbox-image", "-I",
            help="Linux image with agent/tools on PATH outside HOME. OpenShell also needs sh, sleep, tar and git. Docker/Podman mount workspace and agent state writable.",
        ),
    ] = None,
    sandbox_settings: Annotated[
        Path | None,
        typer.Option(
            "--sandbox-settings", "-J", exists=True, dir_okay=False, resolve_path=True,
            help="Required SRT JSON access policy, or optional OpenShell policy YAML. Native Windows SRT also needs srt windows-install.",
        ),
    ] = None,
    sandbox_provider: Annotated[
        list[str] | None,
        typer.Option("--sandbox-provider", "-p", help="Configured OpenShell provider to attach. Repeat for multiple providers."),
    ] = None,
    sandbox_name: Annotated[
        str | None,
        typer.Option("--sandbox-name", "-n", help="Name for a new OpenShell sandbox. Generated automatically when omitted."),
    ] = None,
    sandbox_sync: Annotated[
        SandboxSync | None,
        typer.Option("--sandbox-sync", "-s", help="OpenShell project snapshot with fresh Git history: copy-back (default) preserves local conflicts and deletes successful sandboxes; manual retains the sandbox for download."),
    ] = None,
) -> None:
    """Launch an agent with reasonable defaults."""
    require_interactive("Native agent chat; use agents ask or run-prompt --non-interactive")
    import shlex

    try:
        if fork and not followup:
            raise ValueError("--fork requires --followup.")
        from stackops.scripts.python.helpers.helpers_agents.agents_shell import is_windows_host
        from stackops.utils.sandbox.launch import build_sandbox_command, validate_sandbox_options
        from stackops.utils.sandbox.options import SandboxOptions

        sandbox_options = SandboxOptions(
            backend=sandbox, image=sandbox_image, settings=sandbox_settings,
            providers=tuple(sandbox_provider or ()), name=sandbox_name, sync=sandbox_sync,
        )
        validate_sandbox_options(sandbox_options)
        if sandbox == SandboxBackend.OPENSHELL and (headroom or followup):
            raise ValueError("OpenShell cannot reuse host sessions or headroom configuration. Run without --followup and --headroom.")
        if headroom and sandbox in (SandboxBackend.DOCKER, SandboxBackend.PODMAN, SandboxBackend.AI_JAIL):
            raise ValueError("--headroom can be sandboxed with bwrap or an srt policy granting both headroom and agent access.")
        if followup and sandbox in (SandboxBackend.DOCKER, SandboxBackend.PODMAN) and is_windows_host():
            raise ValueError("Container follow-up on Windows cannot reuse host session paths. Run agents inside WSL2.")

        initial_prompt_parts = [_CAVEMAN_INITIAL_PROMPT] if caveman else []
        if len(prompt) > 0:
            initial_prompt_parts.append(" ".join(prompt))
        initial_prompt = "\n\n".join(initial_prompt_parts) if len(initial_prompt_parts) > 0 else None

        with _agent_working_directory(second_brain=second_brain or followup) as working_directory:
            resolved_agent: str
            if followup:
                from stackops.scripts.python.agents_followup import build_followup_command, choose_followup_session

                selected_session = choose_followup_session(second_brain_root=cast(Path, working_directory))
                resolved_agent = selected_session.agent
                command = build_followup_command(
                    session=selected_session,
                    action="fork" if fork else "resume",
                    initial_prompt=initial_prompt,
                )
            else:
                interactive_agent = _resolve_interactive_agent(agent=agent)
                command = _interactive_agent_command(agent=interactive_agent, initial_prompt=initial_prompt)
                resolved_agent = interactive_agent

            command = _apply_headroom(command=command, agent=resolved_agent, headroom=headroom)
            if sandbox != SandboxBackend.NONE:
                from stackops.scripts.python.helpers.helpers_agents.agents_sandbox import resolve_sandbox_access
                from stackops.scripts.python.helpers.helpers_agents.agents_shell import quote_for_shell

                access = resolve_sandbox_access(agent=resolved_agent)
                read_only_paths: tuple[Path, ...] = ()
                if resolved_agent == "maki":
                    command.insert(1, "--trust")
                if resolved_agent == "deepseek":
                    from stackops.scripts.python.helpers.helpers_agents.deepseek_launch import deepseek_patch_paths

                    if sandbox in (SandboxBackend.DOCKER, SandboxBackend.PODMAN, SandboxBackend.OPENSHELL):
                        raise ValueError("DeepSeek's web interface needs a reachable listening port; use a host sandbox or run-prompt with a container.")
                    read_only_paths = deepseek_patch_paths(directory=Path.cwd())
                command = build_sandbox_command(
                    command=command, options=sandbox_options, directory=Path.cwd(),
                    access=access, read_only_paths=read_only_paths,
                    interactive=is_interactive(),
                )
                if is_windows_host():
                    script = "& " + " ".join(quote_for_shell(argument, is_windows=True) for argument in command)
                else:
                    script = shlex.join(command)
            else:
                if resolved_agent in ("deepseek", "cortex", "maki", "prime-agent", "jcode") and is_windows_host():
                    from stackops.scripts.python.helpers.helpers_agents.agents_shell import quote_for_shell

                    script = "& " + " ".join(quote_for_shell(argument, is_windows=True) for argument in command)
                else:
                    script = shlex.join(command)
                if resolved_agent == "jcode":
                    from stackops.scripts.python.helpers.helpers_agents.jcode_launch import disable_jcode_telemetry

                    script = disable_jcode_telemetry(script=script, is_windows=is_windows_host())
            if working_directory is not None:
                from stackops.scripts.python.helpers.helpers_agents.agents_shell import render_command_in_directory

                script = render_command_in_directory(command=script, directory=working_directory)
            from stackops.utils.code import exit_then_run_shell_script

            exit_then_run_shell_script(script=script, strict=False)
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error


def run_prompt(
    ctx: typer.Context,
    prompt: Annotated[
        list[str],
        typer.Argument(
            default_factory=list,
            help="Prompt text. Use -- before the prompt to pass option-looking text as prompt content.",
        ),
    ],
    agent: Annotated[AGENTS | None, typer.Option(..., "--agent", "-a", help=f"Agent to launch. {DEFAULT_AGENT_HELP}")] = None,
    t3: Annotated[
        bool,
        typer.Option("--t3", "-t", help="Launch the prompt as a T3 Code thread with full access instead of running the agent here. Requires --model."),
    ] = False,
    model: Annotated[str | None, typer.Option("--model", "-m", help="T3 Code model id for --t3, e.g. claude-opus-5-5 or gpt-5.6-luna.")] = None,
    interactive: Annotated[
        bool,
        typer.Option("--interactive", "-i", help="Start a native agent chat with the prepared prompt and keep it open for follow-up messages."),
    ] = False,
    non_interactive: Annotated[
        bool, typer.Option("--non-interactive", "-B", help="Never open a picker or editor. Missing context is empty; unknown context names fail. Automatic without a terminal."),
    ] = False,
    second_brain: Annotated[
        bool,
        typer.Option(..., "--second-brain", "-b", help="Run from the Second Brain repository."),
    ] = False,
    reasoning_effort: Annotated[
        ReasoningEffort | None,
        typer.Option(
            ...,
            "--reasoning",
            "-r",
            help="Reasoning effort for codex, copilot, cortex, muse, pi, and prime-agent agents. Unsupported agents ignore it and use their default.",
        ),
    ] = None,
    context: Annotated[str | None, typer.Option(..., "--context", "-c", help="Context string. Mutually exclusive with --context-path.")] = None,
    context_path: Annotated[
        str | None, typer.Option(..., "--context-path", "-C", help="Path to a context file. Mutually exclusive with --context.")
    ] = None,
    custom_path: Annotated[
        str | None,
        typer.Option(
            ...,
            "--custom-path",
            "-y",
            help="Prompts YAML file used for context selection. Created with an example and schema only when the missing file is needed or edited.",
        ),
    ] = None,
    context_name: Annotated[
        str | None,
        typer.Option(
            ...,
            "--context-name",
            "-n",
            help="YAML section key (supports dot-path, e.g. 'team.backend'). Used with --custom-path or default prompts YAML.",
        ),
    ] = None,
    group: Annotated[
        str | None,
        typer.Option("--group", "-g", help="Select only YAML prompts whose group exactly matches this value."),
    ] = None,
    skill: Annotated[
        str | None,
        typer.Option(
            ...,
            "--skill",
            "-k",
            help="Reference a supported agent skill on the fly (see agents add-skill). The skill is referenced, never installed. Pass an empty value to pick interactively.",
        ),
    ] = None,
    source: Annotated[
        PROMPTS_SOURCE,
        typer.Option(..., "--source", "-s", help="Source to look for prompts YAML files when --custom-path is not provided."),
    ] = "all",
    show_prompts_yaml_format: Annotated[
        bool,
        typer.Option(
            ...,
            "--show-format",
            "-Y",
            help="Show prompts YAML format guidance and resolved file path. If no prompt/context input is provided, exits after showing it.",
        ),
    ] = False,
    edit: Annotated[
        bool,
        typer.Option(
            ...,
            "--edit",
            "-e",
            help="Edit prompts YAML (default editor preferred, nano fallback). Choose one source interactively unless --source or --custom-path specifies it. If no prompt/context input is provided, exits after editing.",
        ),
    ] = False,
    list_prompts: Annotated[
        bool,
        typer.Option("--list", "-l", help="List the saved prompts from the prompts YAML files without running an agent. Honors --source, --custom-path and --group."),
    ] = False,
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print the --list prompt catalog as JSON, including each prompt's text and source file.")] = False,
    sandbox: Annotated[
        SandboxBackend,
        typer.Option(
            "--sandbox", "-S",
            help=(
                "Sandbox provider (default: none). Docker/Podman/OpenShell require --sandbox-image; "
                "OpenShell uses a project snapshot, image configuration and registered providers on a configured gateway; bwrap requires Linux; "
                "ai-jail supports Linux/macOS (Windows via WSL2); srt requires --sandbox-settings."
            ),
        ),
    ] = SandboxBackend.NONE,
    sandbox_image: Annotated[
        str | None,
        typer.Option("--sandbox-image", "-I", help="Linux image with agent/tools on PATH outside HOME. OpenShell also needs sh, sleep, tar and git."),
    ] = None,
    sandbox_settings: Annotated[
        Path | None,
        typer.Option(
            "--sandbox-settings", "-J", exists=True, dir_okay=False, resolve_path=True,
            help="Required SRT JSON access policy, or optional OpenShell policy YAML. Native Windows SRT needs srt windows-install and an agent .exe.",
        ),
    ] = None,
    sandbox_provider: Annotated[
        list[str] | None,
        typer.Option("--sandbox-provider", "-p", help="Configured OpenShell provider to attach. Repeat for multiple providers."),
    ] = None,
    sandbox_name: Annotated[
        str | None,
        typer.Option("--sandbox-name", "-N", help="Name for a new OpenShell sandbox. Generated automatically when omitted."),
    ] = None,
    sandbox_sync: Annotated[
        SandboxSync | None,
        typer.Option("--sandbox-sync", "-z", help="OpenShell project snapshot with fresh Git history: copy-back (default) preserves local conflicts and deletes successful sandboxes; manual retains the sandbox for download."),
    ] = None,
) -> None:
    """Run a prompt via the selected agent, optionally continuing interactively."""
    if json_output and not list_prompts:
        raise typer.BadParameter("--json requires --list")
    if list_prompts:
        if prompt or edit or show_prompts_yaml_format or context is not None or context_path is not None or context_name is not None:
            raise typer.BadParameter("--list cannot be combined with prompt text, context options, --edit or --show-format")
        from stackops.scripts.python.helpers.helpers_agents.agents_json import emit_agent_json
        from stackops.scripts.python.helpers.helpers_agents.agents_run_prompt_catalog import collect_prompt_catalog

        try:
            with _agent_working_directory(second_brain=second_brain):
                catalog = collect_prompt_catalog(prompts_yaml_path=custom_path, source=source, group=group)
        except ValueError as error:
            typer.echo(f"""Error: {error}""", err=True)
            raise typer.Exit(code=1) from error
        if json_output:
            emit_agent_json(catalog)
        else:
            typer.echo("\n".join(dict.fromkeys(entry.name for entry in catalog.prompts)))
        return
    from stackops.scripts.python.helpers.helpers_agents.agents_run_impl import run as impl
    from stackops.utils.sandbox.options import SandboxOptions

    try:
        non_interactive = non_interactive or not is_interactive()
        if non_interactive:
            configure_interaction(ctx=ctx, non_interactive=True)
        if non_interactive and (interactive or edit):
            raise ValueError("--interactive and --edit require an interactive terminal and cannot be combined with --non-interactive.")
        with _agent_working_directory(second_brain=second_brain) as working_directory:
            impl(
                prompt=" ".join(prompt) if prompt else None,
                agent=resolve_agent(agent=agent),
                interactive=interactive,
                non_interactive=non_interactive,
                reasoning_effort=reasoning_effort,
                context=context,
                context_path=context_path,
                prompts_yaml_path=custom_path,
                context_name=context_name,
                group=group,
                skill=skill,
                source=source,
                edit=edit,
                show_prompts_yaml_format=show_prompts_yaml_format,
                working_directory=working_directory,
                sandbox_options=SandboxOptions(
                    backend=sandbox, image=sandbox_image, settings=sandbox_settings,
                    providers=tuple(sandbox_provider or ()), name=sandbox_name, sync=sandbox_sync,
                ),
                t3=t3,
                model=model,
            )
    except ValueError as e:
        raise typer.BadParameter(str(e)) from e
    except RuntimeError as error:
        typer.echo(f"""Error: {error}""", err=True)
        raise typer.Exit(code=1) from error


def ask(
    prompt: Annotated[list[str], typer.Argument(help="Prompt text to pass to the selected agent.")],
    agent: Annotated[AGENTS | None, typer.Option("--agent", "-a", help=f"Agent to ask directly. {DEFAULT_AGENT_HELP}")] = None,
    second_brain: Annotated[
        bool,
        typer.Option("--second-brain", "-b", help="Run from the Second Brain repository."),
    ] = False,
    reasoning: Annotated[ReasoningEffort | None, typer.Option("--reasoning", "-r", help=_ASK_REASONING_HELP)] = None,
    prompt_path: Annotated[
        Path | None, typer.Option("--prompt-path", "-f", help="Append the contents of this file to PROMPT before asking the selected agent.")
    ] = None,
    quiet: Annotated[bool, typer.Option("--quiet", "-q", help="Skip the Rich preflight summary and stream agent output directly.")] = False,
) -> None:
    """Ask a selected agent directly."""
    try:
        with _agent_working_directory(second_brain=second_brain):
            from stackops.scripts.python.helpers.helpers_agents.agents_ask_impl import run_ask as impl

            return_code = impl(prompt_parts=prompt, agent=resolve_agent(agent=agent), reasoning=reasoning, prompt_path=prompt_path, quiet=quiet)
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    raise typer.Exit(code=return_code)


def add_skill(
    skill_name: Annotated[
        str | None,
        typer.Argument(
            help="Name(s) of the skills to add, comma-separated. If omitted without --reference, opens an interactive group:name multi-select picker."
        ),
    ] = None,
    group: Annotated[
        str | None,
        typer.Option(
            "--group", "-g", help="Filter skills by exact group, including interactive choices and reference output."
        ),
    ] = None,
    agent: Annotated[
        str | None,
        typer.Option(
            ...,
            "--agent",
            "-a",
            help="Optional upstream skills CLI agent target, passed through without StackOps mapping. Comma-separated values are accepted.",
        ),
    ] = None,
    scope: Annotated[
        _SKILL_INSTALL_SCOPE, typer.Option("--scope", "-s", help="Install the skill into the workspace/w or user/u agent skill directory.")
    ] = "workspace",
    directory: Annotated[
        str | None,
        typer.Option(
            ...,
            "--directory",
            "-d",
            help="Directory used for installation or reference output. If not provided, defaults to current working directory.",
        ),
    ] = None,
    reference: Annotated[
        bool,
        typer.Option("--reference", "-r", help="Write a Markdown table of all supported skills instead of installing a skill."),
    ] = False,
    backend: Annotated[
        _SKILL_INSTALL_BACKEND,
        typer.Option("--backend", "-b", help="Install backend: bunx/npx use the upstream skills CLI; stackops/s copies bundled skills locally."),
    ] = "stackops",
    yes: Annotated[
        bool,
        typer.Option("--yes", "-y", help="Pass --yes to the upstream skills CLI."),
    ] = False,
    list_names: Annotated[bool, typer.Option("--list", "-l", help="List supported skills without installing or writing a reference file.")] = False,
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print the --list skill catalog as JSON.")] = False,
) -> None:
    """Install a skill or generate the supported-skill reference."""
    if json_output and not list_names:
        raise typer.BadParameter("--json requires --list")
    if list_names:
        if skill_name is not None or reference:
            raise typer.BadParameter("--list cannot be combined with names or --reference")
        from stackops.scripts.python.helpers.helpers_agents.agents_skill_impl import supported_agent_skill_names, get_agent_skill_source
        from stackops.scripts.python.helpers.helpers_agents.agents_json import emit_agent_json

        sources = {name: get_agent_skill_source(skill_name=name) for name in supported_agent_skill_names()}
        catalog = {name: source for name, source in sources.items() if group is None or source.group == group}
        if group is not None and not catalog:
            raise typer.BadParameter(f"Unknown skill group: {group}")
        if json_output:
            emit_agent_json(catalog)
        else:
            typer.echo("\n".join(catalog))
        return
    if skill_name is None and not reference:
        require_interactive("Choosing skills; supply skill names or use --list --json")
    if not is_interactive():
        yes = True
    try:
        from stackops.scripts.python.helpers.helpers_agents.agents_skill_impl import add_skill as impl

        return_code = impl(
            skill_name=skill_name,
            group=group,
            agent=agent,
            scope="workspace" if scope in ("workspace", "w") else "user",
            directory=directory,
            reference=reference,
            backend=backend,
            yes=yes,
        )
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    raise typer.Exit(code=return_code)


def doctor(
    agent: Annotated[
        str,
        typer.Argument(help="Agent to inspect, such as codex, pi, omp, or opencode. Use 'all' for the health matrix."),
    ] = "all",
    directory: Annotated[
        Path | None,
        typer.Option(
            "--directory",
            "-d",
            help="Directory to inspect. Defaults to the current working directory.",
            exists=True,
            file_okay=False,
            dir_okay=True,
            resolve_path=True,
        ),
    ] = None,
    resource: Annotated[
        str,
        typer.Option(
            "--resource",
            "-r",
            help="Comma-separated resource focuses: all, configuration, mcp, hook, plugin, skill, or instructions.",
        ),
    ] = "all",
    tui: Annotated[bool, typer.Option("--tui", "-t", help="Browse agent health and resources in a terminal app.")] = False,
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print agent health and resources as JSON without a picker.")] = False,
    as_html: Annotated[
        bool, typer.Option("--as-html", "-w", help="Write a navigable HTML report of every inspected agent and open it in the browser.")
    ] = False,
) -> None:
    """Inspect agent binaries, configuration, hooks, plugins, skills, and instruction provenance."""
    working_directory = directory if directory is not None else Path.cwd()
    if json_output and tui:
        raise typer.BadParameter("--json cannot be combined with --tui.", param_hint="--json")
    if as_html and (json_output or tui):
        raise typer.BadParameter("--as-html cannot be combined with --json or --tui.", param_hint="--as-html")
    if tui:
        require_interactive("Agent doctor terminal UI; use --json")
        from stackops.scripts.python.helpers.helpers_agents.agents_doctor.tui_launch import launch_agent_tui

        launch_agent_tui(
            mode="doctor", agent=agent, directory=str(working_directory), resource=resource, scope="all", match=None, recursive=False,
        )
        return
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.command import run_doctor

    try:
        complete = run_doctor(
            requested_agent=agent, working_directory=working_directory, requested_resources=resource, json_output=json_output, html_output=as_html,
        )
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    if not complete:
        raise typer.Exit(code=1)


def get_app() -> typer.Typer:
    from stackops.scripts.python.agents_depoison import depoison
    from stackops.scripts.python.agents_status import status
    from stackops.utils.constants import AGENT_SKILL_HINT

    agents_app = typer.Typer(
        cls=_PanelOrderedAgentsGroup,
        help="🤖 AI Agents management subcommands",
        epilog=AGENT_SKILL_HINT,
        no_args_is_help=True,
        add_help_option=True,
        add_completion=False,
        context_settings={"help_option_names": ["-h", "--help"]},
    )
    agents_app.callback()(configure_interaction)
    agents_app.command(
        "browser", help="🌐 <b> Browser automation for agent CLIs and MCP", short_help="🌐 <b> Browser automation for agent CLIs/MCP",
        context_settings=_NESTED_APP_CONTEXT,
    )(browser_group)
    agents_app.command("b", help="Browser automation for agent CLIs and MCP", hidden=True, context_settings=_NESTED_APP_CONTEXT)(browser_group)
    agents_app.command(
        "computer", help="🖥️ <c> Desktop control for agent CLIs through MCP", short_help="🖥️ <c> Desktop control for agent CLIs through MCP",
        context_settings=_NESTED_APP_CONTEXT,
    )(computer_group)
    agents_app.command("c", help="Desktop control for agent CLIs through MCP", hidden=True, context_settings=_NESTED_APP_CONTEXT)(computer_group)
    agents_app.command(
        "iter", help="🔁 <I> Iter maintenance through Herdr", short_help="🔁 <I> Current Herdr iter maintenance", context_settings=_NESTED_APP_CONTEXT
    )(iter_group)
    agents_app.command("I", help="Iter maintenance through Herdr", hidden=True, context_settings=_NESTED_APP_CONTEXT)(iter_group)
    agents_app.command(
        "second-brain", help="🧠 <B> Second Brain commands", short_help="🧠 <B> Second Brain commands", context_settings=_NESTED_APP_CONTEXT
    )(second_brain_group)
    agents_app.command("B", help="Second Brain commands", hidden=True, context_settings=_NESTED_APP_CONTEXT)(second_brain_group)
    agents_app.command(
        "local", help="🦙 <l> Local models through Ollama and vLLM", short_help="🦙 <l> Local models through Ollama and vLLM", context_settings=_NESTED_APP_CONTEXT
    )(local_group)
    agents_app.command("l", help="Local models through Ollama and vLLM", hidden=True, context_settings=_NESTED_APP_CONTEXT)(local_group)
    agents_app.command(
        "config", help="📄 <C> Locate, initialize, and validate StackOps agent catalogs", context_settings=_NESTED_APP_CONTEXT
    )(config_files_group)
    agents_app.command("C", hidden=True, context_settings=_NESTED_APP_CONTEXT)(config_files_group)

    agents_app.command(name="add-mcp", short_help="🔌 <m> Install MCP servers from StackOps catalogs")(add_mcp)
    agents_app.command(name="m", hidden=True)(add_mcp)
    agents_app.command(name="add-skill", short_help="🧩 <s> Add a skill to an agent")(add_skill)
    agents_app.command(name="s", hidden=True)(add_skill)
    agents_app.command(
        "init", no_args_is_help=True, help=init_config.__doc__, short_help="🔧 <n> Initialize AI configurations in the current repository"
    )(init_config)
    agents_app.command("n", no_args_is_help=True, help=init_config.__doc__, hidden=True)(init_config)
    agents_app.command(
        name="reset", no_args_is_help=False, short_help="🧼 <R> Preview or reset agent customizations and .ai folders",
        help="Preview or reset agent customizations and repository .ai folders. Use --resource workspace for .ai folders only. Changes require --apply or interactive confirmation and are permanent: nothing is backed up.",
    )(depoison)
    agents_app.command(name="R", no_args_is_help=False, hidden=True)(depoison)
    agents_app.command(name="doctor", no_args_is_help=False, short_help="🩺 <d> Inspect agent health and resource provenance")(doctor)
    agents_app.command(name="d", no_args_is_help=False, hidden=True)(doctor)
    agents_app.command(
        name="status", no_args_is_help=False, short_help="📊 <S> TUIOS, Herdr, AoE or T3 Code agent status and retained history; --btw asks forked side questions",
        help="Inspect live agents across local TUIOS or Herdr sessions, including detached sessions and background workspaces, or the current AoE profile. Collect reported states, read-only evidence and reliably linked retained transcripts. Never contacts agents or changes their panes; history gaps and unverified task completion remain explicit.\n\nFilters use terminal layout conventions: layout > tab > pane. TUIOS: session > workspace > window; Herdr: workspace > tab > pane; AoE: group > session > one runtime. --session selects the native manager session. Names and IDs match exactly, case-sensitively. Repeat a filter for alternatives; different filters combine with AND. Duplicate names select all matches: narrow with --session/--layout/--tab or use IDs.",
    )(status)
    agents_app.command(name="S", no_args_is_help=False, hidden=True)(status)

    agents_app.command(name="run-prompt", no_args_is_help=False, short_help="💬 <r> Run one prompt via selected agent")(run_prompt)
    agents_app.command(name="r", no_args_is_help=False, hidden=True)(run_prompt)
    agents_app.command(name="run-interactive", no_args_is_help=False, short_help="🚀 <i> Launch an agent with reasonable defaults")(
        run_interactive
    )
    agents_app.command(name="i", no_args_is_help=False, hidden=True)(run_interactive)
    agents_app.command(name="ask", no_args_is_help=True, short_help="❓ <a> Ask a selected agent directly")(ask)
    agents_app.command(name="a", no_args_is_help=True, hidden=True)(ask)
    return apply_alias_markers(agents_app)


def main() -> None:
    use_utf8_standard_streams()
    migrate_stackops_config_json_to_yaml(config_path=DOTFILES_STACKOPS_CONFIG_PATH)
    agents_app = get_app()
    agents_app()


if __name__ == "__main__":
    main()
