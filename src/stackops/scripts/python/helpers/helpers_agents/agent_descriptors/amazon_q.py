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
    from stackops.scripts.python.ai.solutions.q import amazon_q

    return amazon_q.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.amazon_q import DEFINITION

    return DEFINITION


def _sandbox_access() -> SandboxAccess:
    home = Path.home()
    xdg = xdg_directories(home=home)
    is_macos = platform.system() == "Darwin"
    data_directory = home / "Library/Application Support/amazon-q" if is_macos else xdg["XDG_DATA_HOME"] / "amazon-q"
    return unique_sandbox_access(
        directories=(xdg["XDG_CONFIG_HOME"] / "amazon-q", data_directory, home / ".amazonq", home / ".aws/amazonq"),
        environment=(*XDG_ENVIRONMENT, "AWS_PROFILE", *PROVIDER_ENVIRONMENT),
        environment_overrides={"XDG_DATA_HOME": str(data_directory.parent)} if is_macos else {},
    )


def _sandbox_requirement(container: bool) -> None:
    if platform.system() == "Windows" and not container:
        raise ValueError("Amazon Q requires WSL on Windows. Run agents inside WSL2 or select a Linux container sandbox.")


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_settings_with_mcp_servers

    write_settings_with_mcp_servers(path=path, resolved_servers=resolved_servers, ensure_mcp_enabled=False)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="q",
        installer_app="q",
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
    t3_driver=None,
    add_skill_target=None,
    browser_skills_agent=None,
    browser_use_skill_target="agents",
    headless_command=lambda request: f"q chat {request.prompt_content_expr}",
    interactive_prompt=None,
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=lambda request: SandboxedPromptPlan(
        command=["q", "chat", request.prompt_text], input_paths=(), access=request.access, output_filter=None,
    ),
    sandbox_requirement=_sandbox_requirement,
    mcp=McpInstall(
        workspace_path=lambda repo_root: repo_root / ".amazonq" / "settings.json",
        user_path=lambda home_dir: home_dir / ".config" / "amazon-q" / "settings.json",
        write=_write_mcp,
    ),
    parallel_launch=None,
)
