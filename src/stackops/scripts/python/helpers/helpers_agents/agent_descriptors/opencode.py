from pathlib import Path
from typing import Final

from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import (
    AgentDescriptor,
    AgentReasoningSupport,
    ConfigAgentDescriptor,
    FOLLOWUP_ACTION,
    FollowupSupport,
    InteractiveSession,
    McpInstall,
    SandboxedPromptPlan,
)
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import PROVIDER_ENVIRONMENT, XDG_ENVIRONMENT, xdg_directories
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.opencode import opencode

    return opencode.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.opencode import DEFINITION

    return DEFINITION


def _session_command(initial_prompt: str | None) -> list[str]:
    command = ["opencode"]
    if initial_prompt is not None:
        command.extend(["--prompt", initial_prompt])
    return command


def _followup_command(*, session_id: str, action: FOLLOWUP_ACTION, initial_prompt: str | None) -> list[str]:
    command = ["opencode", "--session", session_id]
    if action == "fork":
        command.append("--fork")
    if initial_prompt is not None:
        command.extend(["--prompt", initial_prompt])
    return command


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_opencode_config

    write_opencode_config(path=path, resolved_servers=resolved_servers)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="opencode",
        installer_app="opencode",
        openrouter_zdr="OpenRouter provider request defaults",
        build_configuration=_build_configuration,
        doctor_definition=_doctor_definition,
        sandbox_access=lambda: SandboxAccess(
            writable_paths=tuple(directory / "opencode" for directory in xdg_directories(home=Path.home()).values()),
            environment_names=(*XDG_ENVIRONMENT, *PROVIDER_ENVIRONMENT),
            environment_overrides={},
        ),
        telemetry=None,
        session=InteractiveSession(
            names=("opencode", "oc"), build_command=_session_command, sandbox_arguments=(), sandbox_read_only_paths=None,
        ),
        powershell_call_syntax=False,
        headroom=False,
        followup=FollowupSupport(display_name="OpenCode", labels=("opencode",), fork=True, build_command=_followup_command),
    ),
    reasoning=AgentReasoningSupport(efforts=(), note=None),
    t3_driver="opencode",
    add_skill_target=None,
    browser_skills_agent="opencode",
    browser_use_skill_target="opencode",
    headless_command=lambda request: f"opencode run {request.prompt_content_expr}",
    interactive_prompt=lambda request: ["opencode", "--prompt", request.prompt],
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=lambda request: SandboxedPromptPlan(
        command=["opencode", "run", request.prompt_text], input_paths=(), access=request.access, output_filter=None,
    ),
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path=lambda repo_root: repo_root / ".opencode" / "opencode.jsonc",
        user_path=lambda home_dir: home_dir / ".config" / "opencode" / "opencode.jsonc",
        write=_write_mcp,
    ),
    parallel_launch=None,
)
