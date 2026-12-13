from pathlib import Path
from typing import Final

from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import (
    AgentDescriptor,
    AgentReasoningSupport,
    ConfigAgentDescriptor,
    FOLLOWUP_ACTION,
    FollowupSupport,
    HeadlessRequest,
    InteractivePromptRequest,
    InteractiveSession,
    McpInstall,
    ParallelLaunch,
    SandboxedPromptPlan,
    SandboxedPromptRequest,
)
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import PROVIDER_ENVIRONMENT, configured_directory
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.freehand_paths import resolve_freehand_home
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.schemas.fire_agents.fire_agents_types import AI_SPEC
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.freehand import freehand

    return freehand.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.freehand import DEFINITION

    return DEFINITION


def _session_command(initial_prompt: str | None) -> list[str]:
    from stackops.scripts.python.helpers.helpers_agents.freehand_launch import freehand_first_message

    command = ["freehand"]
    if initial_prompt is not None:
        command.append(freehand_first_message(text=initial_prompt))
    return command


def _followup_command(*, session_id: str, action: FOLLOWUP_ACTION, initial_prompt: str | None) -> list[str]:
    from stackops.scripts.python.helpers.helpers_agents.freehand_launch import freehand_first_message

    command = ["freehand", "--resume", session_id]
    if action == "fork":
        command.append("--fork")
    if initial_prompt is not None:
        command.append(freehand_first_message(text=initial_prompt))
    return command


def _headless_command(request: HeadlessRequest) -> str:
    from stackops.scripts.python.helpers.helpers_agents.freehand_launch import build_freehand_command, render_freehand_prompt_command

    command = build_freehand_command(model=request.model, provider=request.provider, reasoning_effort=request.reasoning_effort)
    return render_freehand_prompt_command(command=command, prompt_file=request.prompt_file, is_windows=request.is_windows)


def _interactive_prompt_command(request: InteractivePromptRequest) -> list[str]:
    from stackops.scripts.python.helpers.helpers_agents.freehand_launch import build_freehand_command, freehand_first_message

    return [
        *build_freehand_command(model=None, provider=None, reasoning_effort=request.reasoning_effort),
        freehand_first_message(text=request.prompt),
    ]


def _sandboxed_prompt(request: SandboxedPromptRequest) -> SandboxedPromptPlan:
    from stackops.scripts.python.helpers.helpers_agents.freehand_launch import build_freehand_command

    return SandboxedPromptPlan(
        command=[*build_freehand_command(model=None, provider=None, reasoning_effort=request.reasoning_effort), "--print", "-"],
        input_paths=(), access=request.access, output_filter=None,
    )


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.freehand_mcp import write_freehand_mcp_config

    write_freehand_mcp_config(path=path, resolved_servers=resolved_servers)


def _parallel_launcher(*, ai_spec: AI_SPEC, prompt_path: Path, repo_root: Path) -> str:
    from stackops.scripts.python.helpers.helpers_agents.agentic_frameworks.fire_freehand import fire_freehand

    return fire_freehand(ai_spec=ai_spec, prompt_path=prompt_path, repo_root=repo_root)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="freehand",
        installer_app="freehand",
        openrouter_zdr="Requires OpenRouter account/API-key enforcement",
        build_configuration=_build_configuration,
        doctor_definition=_doctor_definition,
        sandbox_access=lambda: SandboxAccess(
            writable_paths=(configured_directory(name="FREEHAND_HOME", directory=Path.home() / ".freehand"),),
            environment_names=("FREEHAND_HOME", *PROVIDER_ENVIRONMENT),
            environment_overrides={},
        ),
        telemetry=None,
        session=InteractiveSession(
            names=("freehand", "fh"), build_command=_session_command, sandbox_arguments=(), sandbox_read_only_paths=None,
        ),
        powershell_call_syntax=True,
        headroom=False,
        followup=FollowupSupport(display_name="Freehand", labels=("freehand",), fork=True, build_command=_followup_command),
    ),
    reasoning=AgentReasoningSupport(
        efforts=("none", "low", "medium", "high", "xhigh"),
        note="Freehand refuses to start with a level its selected model does not take",
    ),
    t3_driver=None,
    add_skill_target="codex",
    browser_skills_agent="codex",
    browser_use_skill_target="agents",
    headless_command=_headless_command,
    interactive_prompt=_interactive_prompt_command,
    sandboxed_prompt_delivery="stdin",
    sandboxed_prompt=_sandboxed_prompt,
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path="Freehand reads MCP servers only from its user config.json and a repository cannot add any; install with --scope user",
        user_path=lambda home_dir: resolve_freehand_home(home_dir=home_dir) / "config.json",
        write=_write_mcp,
    ),
    parallel_launch=ParallelLaunch(launcher=_parallel_launcher, hosts=("local", "docker"), api_keys=None),
)
