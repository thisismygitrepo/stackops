import os
import platform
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
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import configured_directory, unique_sandbox_access, xdg_directories
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.cursor import cursors

    return cursors.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.cursor_agent import DEFINITION

    return DEFINITION


def _sandbox_access() -> SandboxAccess:
    home = Path.home()
    directory = home / ".cursor"
    if platform.system() == "Linux" and os.environ.get("XDG_CONFIG_HOME", "").strip():
        directory = xdg_directories(home=home)["XDG_CONFIG_HOME"] / "cursor"
    directories = (configured_directory(name="CURSOR_CONFIG_DIR", directory=directory),)
    return unique_sandbox_access(
        directories=directories,
        environment=("CURSOR_CONFIG_DIR", "XDG_CONFIG_HOME", "CURSOR_API_KEY"),
        environment_overrides={"CURSOR_CONFIG_DIR": str(directories[0])},
    )


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_mcp_servers_file

    write_mcp_servers_file(path=path, resolved_servers=resolved_servers)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="cursor-agent",
        installer_app="cursor-cli",
        openrouter_zdr=None,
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
    t3_driver="cursor",
    add_skill_target=None,
    browser_skills_agent="cursor",
    browser_use_skill_target="cursor",
    headless_command=lambda request: f"cursor-agent -p {request.prompt_content_expr} --output-format text",
    interactive_prompt=lambda request: ["cursor-agent", "--", request.prompt],
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=lambda request: SandboxedPromptPlan(
        command=["cursor-agent", "-p", request.prompt_text, "--output-format", "text"], input_paths=(), access=request.access, output_filter=None,
    ),
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path=lambda repo_root: repo_root / ".cursor" / "mcp.json",
        user_path=lambda home_dir: home_dir / ".cursor" / "mcp.json",
        write=_write_mcp,
    ),
    parallel_launch=None,
)
