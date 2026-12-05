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
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import PROVIDER_ENVIRONMENT, unique_sandbox_access
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.droid import droid

    return droid.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.droid import DEFINITION

    return DEFINITION


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_settings_with_mcp_servers

    write_settings_with_mcp_servers(path=path, resolved_servers=resolved_servers, ensure_mcp_enabled=False)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="droid",
        installer_app="droid",
        openrouter_zdr="ZDR added to existing repository OpenRouter model settings",
        build_configuration=_build_configuration,
        doctor_definition=_doctor_definition,
        sandbox_access=lambda: unique_sandbox_access(
            directories=(Path.home() / ".factory",),
            environment=("FACTORY_API_KEY", "FACTORY_DROID_AUTO_UPDATE_ENABLED", *PROVIDER_ENVIRONMENT),
            environment_overrides={},
        ),
        telemetry=None,
        session=None,
        powershell_call_syntax=False,
        headroom=False,
        followup=None,
    ),
    reasoning=AgentReasoningSupport(efforts=(), note=None),
    t3_driver=None,
    add_skill_target=None,
    browser_skills_agent="droid",
    browser_use_skill_target="agents",
    headless_command=lambda request: f"droid exec -f {request.prompt_file_q}",
    interactive_prompt=lambda request: ["droid", "--", request.prompt],
    sandboxed_prompt_delivery="file",
    sandboxed_prompt=lambda request: SandboxedPromptPlan(
        command=["droid", "exec", "-f", request.prompt_argument], input_paths=(), access=request.access, output_filter=None,
    ),
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path=lambda repo_root: repo_root / ".factory" / "settings.json",
        user_path=lambda home_dir: home_dir / ".factory" / "settings.json",
        write=_write_mcp,
    ),
    parallel_launch=None,
)
