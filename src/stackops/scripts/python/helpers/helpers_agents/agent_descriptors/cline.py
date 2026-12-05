from pathlib import Path
from typing import Final

from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import (
    AgentDescriptor,
    AgentReasoningSupport,
    ConfigAgentDescriptor,
    HeadlessRequest,
    McpInstall,
    SandboxedPromptPlan,
    SandboxedPromptRequest,
)
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import PROVIDER_ENVIRONMENT, configured_directory, unique_sandbox_access
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.agents_shell import quote_for_shell
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.sandbox.options import SandboxAccess, SandboxBackend


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.cline import cline

    return cline.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.cline import DEFINITION

    return DEFINITION


def _sandbox_access() -> SandboxAccess:
    directory = Path.home() / ".cline"
    return unique_sandbox_access(
        directories=(
            directory, configured_directory(name="CLINE_DATA_DIR", directory=directory / "data"),
            configured_directory(name="CLINE_HOOKS_DIR", directory=directory / "hooks"),
        ),
        environment=("CLINE_DATA_DIR", "CLINE_HOOKS_DIR", "CLINE_API_KEY", "CLINE_COMMAND_PERMISSIONS", *PROVIDER_ENVIRONMENT),
        environment_overrides={},
    )


def _headless_command(request: HeadlessRequest) -> str:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import resolve_agent_launch_prefix
    from stackops.utils.repos.project import resolve_project_root

    prefix = resolve_agent_launch_prefix(agent="cline", repo_root=resolve_project_root(current_dir=Path.cwd()))
    prefix_q = "".join(f" {quote_for_shell(value, is_windows=request.is_windows)}" for value in prefix)
    return f"cline{prefix_q} --yolo {request.prompt_content_expr}"


def _sandboxed_prompt(request: SandboxedPromptRequest) -> SandboxedPromptPlan:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import resolve_agent_launch_prefix
    from stackops.utils.repos.project import resolve_project_root
    from stackops.utils.sandbox.containers import container_path

    prefix = resolve_agent_launch_prefix(agent="cline", repo_root=resolve_project_root(current_dir=Path.cwd()))
    access = request.access
    input_paths: tuple[Path, ...] = ()
    if prefix:
        config_directory = Path(prefix[1])
        access = SandboxAccess(
            writable_paths=(*access.writable_paths, config_directory),
            environment_names=access.environment_names, environment_overrides=access.environment_overrides,
        )
        if request.container:
            prefix[1] = container_path(config_directory, is_windows=request.is_windows)
        elif request.backend == SandboxBackend.OPENSHELL:
            input_paths = (config_directory,)
    return SandboxedPromptPlan(command=["cline", *prefix, "--yolo", request.prompt_text], input_paths=input_paths, access=access, output_filter=None)


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_cline_mcp_settings

    write_cline_mcp_settings(path=path, resolved_servers=resolved_servers)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="cline",
        installer_app="cline",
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
    browser_skills_agent="cline",
    browser_use_skill_target="agents",
    headless_command=_headless_command,
    interactive_prompt=None,
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=_sandboxed_prompt,
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path=lambda repo_root: repo_root / ".cline" / "data" / "settings" / "cline_mcp_settings.json",
        user_path=lambda home_dir: home_dir / ".cline" / "data" / "settings" / "cline_mcp_settings.json",
        write=_write_mcp,
    ),
    parallel_launch=None,
)
