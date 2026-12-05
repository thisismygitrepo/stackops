from pathlib import Path
from typing import Final

from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import (
    AgentDescriptor,
    AgentReasoningSupport,
    ConfigAgentDescriptor,
    FOLLOWUP_ACTION,
    FollowupSupport,
    McpInstall,
    SandboxedPromptPlan,
)
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import PROVIDER_ENVIRONMENT, configured_directory, unique_sandbox_access
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.claude import claude

    return claude.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.claude import DEFINITION

    return DEFINITION


def _sandbox_access() -> SandboxAccess:
    directories = (configured_directory(name="CLAUDE_CONFIG_DIR", directory=Path.home() / ".claude"),)
    return unique_sandbox_access(
        directories=directories,
        environment=(
            "CLAUDE_CONFIG_DIR", "CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX",
            "CLAUDE_CODE_USE_FOUNDRY", "ANTHROPIC_MODEL", "ANTHROPIC_VERTEX_PROJECT_ID", "CLOUD_ML_REGION",
            *PROVIDER_ENVIRONMENT,
        ),
        environment_overrides={"CLAUDE_CONFIG_DIR": str(directories[0])},
    )


def _followup_command(*, session_id: str, action: FOLLOWUP_ACTION, initial_prompt: str | None) -> list[str]:
    command = ["claude", "--resume", session_id]
    if action == "fork":
        command.append("--fork-session")
    if initial_prompt is not None:
        command.extend(["--", initial_prompt])
    return command


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_mcp_servers_file

    write_mcp_servers_file(path=path, resolved_servers=resolved_servers)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="claude",
        installer_app="claude-code",
        openrouter_zdr="ZDR added when project settings select OpenRouter",
        build_configuration=_build_configuration,
        doctor_definition=_doctor_definition,
        sandbox_access=_sandbox_access,
        telemetry=None,
        session=None,
        powershell_call_syntax=False,
        headroom=False,
        followup=FollowupSupport(
            display_name="Claude Code", labels=("claude", "claude code", "claude-code"), fork=True, build_command=_followup_command,
        ),
    ),
    reasoning=AgentReasoningSupport(efforts=(), note=None),
    t3_driver="claudeAgent",
    add_skill_target=None,
    browser_skills_agent="claude-code",
    browser_use_skill_target="claude",
    headless_command=lambda request: f"claude -p {request.prompt_content_expr}",
    interactive_prompt=lambda request: ["claude", "--", request.prompt],
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=lambda request: SandboxedPromptPlan(
        command=["claude", "-p", request.prompt_text], input_paths=(), access=request.access, output_filter=None,
    ),
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path=lambda repo_root: repo_root / ".mcp.json",
        user_path=lambda home_dir: home_dir / ".claude.json",
        write=_write_mcp,
    ),
    parallel_launch=None,
)
