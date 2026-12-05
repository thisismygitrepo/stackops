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
    from stackops.scripts.python.ai.solutions.qwen_code import qwen_code

    return qwen_code.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.qwen import DEFINITION

    return DEFINITION


def _sandbox_access() -> SandboxAccess:
    directory = configured_directory(name="QWEN_HOME", directory=Path.home() / ".qwen")
    return unique_sandbox_access(
        directories=(directory, configured_directory(name="QWEN_RUNTIME_DIR", directory=directory)),
        environment=("QWEN_HOME", "QWEN_RUNTIME_DIR", "OPENAI_MODEL", "QWEN_MODEL", *PROVIDER_ENVIRONMENT),
        environment_overrides={},
    )


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_settings_with_mcp_servers

    write_settings_with_mcp_servers(path=path, resolved_servers=resolved_servers, ensure_mcp_enabled=True)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="qwen",
        installer_app="qwen-code",
        openrouter_zdr="ZDR added to existing repository OpenRouter model settings",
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
    browser_skills_agent="qwen-code",
    browser_use_skill_target="agents",
    headless_command=lambda request: f"qwen --yolo --prompt {request.prompt_file_q}",
    interactive_prompt=lambda request: ["qwen", "--yolo", "--prompt-interactive", request.prompt],
    sandboxed_prompt_delivery="file",
    sandboxed_prompt=lambda request: SandboxedPromptPlan(
        command=["qwen", "--yolo", "--prompt", request.prompt_argument], input_paths=(), access=request.access, output_filter=None,
    ),
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path=lambda repo_root: repo_root / ".qwen" / "settings.json",
        user_path=lambda home_dir: home_dir / ".qwen" / "settings.json",
        write=_write_mcp,
    ),
    parallel_launch=None,
)
