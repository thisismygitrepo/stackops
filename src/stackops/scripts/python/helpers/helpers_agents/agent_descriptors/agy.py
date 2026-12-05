from pathlib import Path
from typing import Final

from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import (
    AgentDescriptor,
    AgentReasoningSupport,
    ConfigAgentDescriptor,
    McpInstall,
    SandboxedPromptPlan,
)
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import unique_sandbox_access
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.antigravity import antigravity

    return antigravity.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.agy import DEFINITION

    return DEFINITION


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_antigravity_mcp_config

    write_antigravity_mcp_config(path=path, resolved_servers=resolved_servers)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="agy",
        installer_app="antigravity",
        openrouter_zdr=None,
        build_configuration=_build_configuration,
        doctor_definition=_doctor_definition,
        sandbox_access=lambda: unique_sandbox_access(
            directories=(Path.home() / ".gemini/antigravity-cli",),
            environment=("GEMINI_API_KEY", "GOOGLE_GEMINI_BASE_URL", "AGY_CLI_DISABLE_AUTO_UPDATE"),
            environment_overrides={},
        ),
        telemetry=None,
        session=None,
        powershell_call_syntax=False,
        headroom=False,
        followup=None,
    ),
    reasoning=AgentReasoningSupport(efforts=(), note=None),
    t3_driver="antigravity",
    add_skill_target=None,
    browser_skills_agent="antigravity-cli",
    browser_use_skill_target="agents",
    headless_command=lambda request: f"agy --print --dangerously-skip-permissions {request.prompt_content_expr}",
    interactive_prompt=lambda request: ["agy", "--dangerously-skip-permissions", "--prompt-interactive", request.prompt],
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=lambda request: SandboxedPromptPlan(
        command=["agy", "--print", "--dangerously-skip-permissions", request.prompt_text], input_paths=(), access=request.access, output_filter=None,
    ),
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path=lambda repo_root: repo_root / ".agents" / "mcp_config.json",
        user_path=lambda home_dir: home_dir / ".gemini" / "antigravity-cli" / "mcp_config.json",
        write=_write_mcp,
    ),
    parallel_launch=None,
)
