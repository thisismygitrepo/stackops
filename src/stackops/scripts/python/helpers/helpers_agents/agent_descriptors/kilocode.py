import os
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
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import (
    PROVIDER_ENVIRONMENT,
    XDG_ENVIRONMENT,
    unique_sandbox_access,
    xdg_directories,
)
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.kilocode import kilocode

    return kilocode.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.kilocode import DEFINITION

    return DEFINITION


def _sandbox_access() -> SandboxAccess:
    xdg = xdg_directories(home=Path.home())
    directories = tuple(root / "kilo" for root in xdg.values()) + (xdg["XDG_CONFIG_HOME"] / "kilocode",)
    custom_directory = os.environ.get("KILO_CONFIG_DIR")
    if custom_directory is not None and custom_directory.strip():
        directories += (Path(custom_directory).expanduser().absolute(),)
    return unique_sandbox_access(
        directories=directories,
        environment=("KILO_CONFIG_DIR", "KILO_CONFIG_CONTENT", "KILOCODE_TOKEN", *XDG_ENVIRONMENT, *PROVIDER_ENVIRONMENT),
        environment_overrides={},
    )


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_mcp_servers_file

    write_mcp_servers_file(path=path, resolved_servers=resolved_servers)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="kilocode",
        installer_app="kilocode",
        openrouter_zdr="OpenRouter provider request defaults",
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
    browser_skills_agent="kilo",
    browser_use_skill_target="agents",
    headless_command=lambda request: f"kilocode {request.prompt_content_expr}",
    interactive_prompt=None,
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=lambda request: SandboxedPromptPlan(
        command=["kilocode", request.prompt_text], input_paths=(), access=request.access, output_filter=None,
    ),
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path=lambda repo_root: repo_root / ".kilocode" / "mcp.json",
        user_path=lambda home_dir: home_dir / ".config" / "kilocode" / "mcp.json",
        write=_write_mcp,
    ),
    parallel_launch=None,
)
