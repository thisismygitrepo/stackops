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
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import PROVIDER_ENVIRONMENT, configured_directory, unique_sandbox_access
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.forge import forge

    return forge.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.forge import DEFINITION

    return DEFINITION


def _sandbox_access() -> SandboxAccess:
    home = Path.home()
    directory = home / "forge" if (home / "forge").is_dir() else home / ".forge"
    return unique_sandbox_access(
        directories=(configured_directory(name="FORGE_CONFIG", directory=directory),),
        environment=("FORGE_CONFIG", "FORGE_API_KEY", "OPENAI_URL", *PROVIDER_ENVIRONMENT),
        environment_overrides={},
    )


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_mcp_servers_file

    write_mcp_servers_file(path=path, resolved_servers=resolved_servers)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="forge",
        installer_app="forge",
        openrouter_zdr="Requires OpenRouter account/API-key enforcement",
        build_configuration=_build_configuration,
        doctor_definition=_doctor_definition,
        sandbox_access=_sandbox_access,
        telemetry=None,
        session=None,
        powershell_call_syntax=False,
        headroom=False,
        followup=None,
    ),
    reasoning=AgentReasoningSupport(efforts=(), note=None),
    t3_driver=None,
    add_skill_target=None,
    browser_skills_agent="forgecode",
    browser_use_skill_target="agents",
    headless_command=lambda request: f"forge -p {request.prompt_content_expr}",
    interactive_prompt=None,
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=lambda request: SandboxedPromptPlan(
        command=["forge", "-p", request.prompt_text], input_paths=(), access=request.access, output_filter=None,
    ),
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path=lambda repo_root: repo_root / ".mcp.json",
        user_path=lambda home_dir: home_dir / "forge" / ".mcp.json",
        write=_write_mcp,
    ),
    parallel_launch=None,
)
