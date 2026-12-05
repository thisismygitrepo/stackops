import os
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
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import configured_directory
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.agents_shell import quote_for_shell
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.schemas.fire_agents.fire_agents_types import AI_SPEC
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.copilot import github_copilot

    return github_copilot.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.copilot import DEFINITION

    return DEFINITION


def _session_command(initial_prompt: str | None) -> list[str]:
    command = ["copilot", "--yolo"]
    if initial_prompt is not None:
        command.extend(["--interactive", initial_prompt])
    return command


def _followup_command(*, session_id: str, action: FOLLOWUP_ACTION, initial_prompt: str | None) -> list[str]:
    command = ["copilot", "--yolo", f"--resume={session_id}"]
    if initial_prompt is not None:
        command.extend(["--interactive", initial_prompt])
    return command


def _headless_command(request: HeadlessRequest) -> str:
    from stackops.scripts.python.helpers.helpers_agents.reasoning_capabilities import copilot_reasoning_args

    model_arg = ""
    if request.model is not None:
        model_arg = f" --model {quote_for_shell(request.model, is_windows=request.is_windows)}"
    reasoning_arg = ""
    copilot_reasoning = copilot_reasoning_args(reasoning_effort=request.reasoning_effort)
    if len(copilot_reasoning) > 0:
        reasoning_arg = f" {copilot_reasoning[0]} {quote_for_shell(copilot_reasoning[1], is_windows=request.is_windows)}"
    return f"copilot{model_arg}{reasoning_arg} -p {request.prompt_content_expr} --yolo"


def _interactive_prompt_command(request: InteractivePromptRequest) -> list[str]:
    from stackops.scripts.python.helpers.helpers_agents.reasoning_capabilities import copilot_reasoning_args

    return ["copilot", *copilot_reasoning_args(reasoning_effort=request.reasoning_effort), "--yolo", "--interactive", request.prompt]


def _sandboxed_prompt(request: SandboxedPromptRequest) -> SandboxedPromptPlan:
    from stackops.scripts.python.helpers.helpers_agents.reasoning_capabilities import copilot_reasoning_args

    return SandboxedPromptPlan(
        command=["copilot", *copilot_reasoning_args(reasoning_effort=request.reasoning_effort), "-p", request.prompt_text, "--yolo"],
        input_paths=(), access=request.access, output_filter=None,
    )


def _mcp_user_path(home_dir: Path) -> Path:
    copilot_home = os.environ.get("COPILOT_HOME")
    if copilot_home is not None and copilot_home.strip() != "":
        return Path(copilot_home).expanduser() / "mcp-config.json"
    return home_dir / ".copilot" / "mcp-config.json"


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_copilot_cli_config

    write_copilot_cli_config(path=path, resolved_servers=resolved_servers)


def _parallel_launcher(*, ai_spec: AI_SPEC, prompt_path: Path, repo_root: Path) -> str:
    from stackops.scripts.python.helpers.helpers_agents.agentic_frameworks.fire_copilot import fire_copilot

    return fire_copilot(ai_spec=ai_spec, prompt_path=prompt_path, repo_root=repo_root)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="copilot",
        installer_app="copilot",
        openrouter_zdr="Requires OpenRouter account/API-key enforcement",
        build_configuration=_build_configuration,
        doctor_definition=_doctor_definition,
        sandbox_access=lambda: SandboxAccess(
            writable_paths=(configured_directory(name="COPILOT_HOME", directory=Path.home() / ".copilot"),),
            environment_names=(
                "COPILOT_HOME",
                "COPILOT_GITHUB_TOKEN",
                "GH_TOKEN",
                "GITHUB_TOKEN",
                "COPILOT_GH_HOST",
                "GH_HOST",
                "COPILOT_PROVIDER_BASE_URL",
                "COPILOT_PROVIDER_API_KEY",
                "COPILOT_MODEL",
            ),
            environment_overrides={},
        ),
        telemetry=None,
        session=InteractiveSession(
            names=("copilot", "c"), build_command=_session_command, sandbox_arguments=(), sandbox_read_only_paths=None,
        ),
        powershell_call_syntax=False,
        headroom=True,
        followup=FollowupSupport(display_name="Copilot", labels=("copilot", "github copilot"), fork=False, build_command=_followup_command),
    ),
    reasoning=AgentReasoningSupport(efforts=("low", "medium", "high", "xhigh"), note=None),
    t3_driver=None,
    add_skill_target=None,
    browser_skills_agent="github-copilot",
    browser_use_skill_target="copilot",
    headless_command=_headless_command,
    interactive_prompt=_interactive_prompt_command,
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=_sandboxed_prompt,
    sandbox_requirement=None,
    mcp=McpInstall(workspace_path=lambda repo_root: repo_root / ".mcp.json", user_path=_mcp_user_path, write=_write_mcp),
    parallel_launch=ParallelLaunch(launcher=_parallel_launcher, hosts=("docker",), api_keys=None),
)
