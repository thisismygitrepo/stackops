import os
import platform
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
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import (
    XDG_ENVIRONMENT,
    configured_directory,
    unique_sandbox_access,
    xdg_directories,
)
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.agents_shell import quote_for_shell
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.oz import oz

    return oz.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.oz import DEFINITION

    return DEFINITION


def _sandbox_access() -> SandboxAccess:
    home = Path.home()
    host_system = platform.system()
    xdg = xdg_directories(home=home)
    local_app_data = configured_directory(name="LOCALAPPDATA", directory=home / "AppData/Local")
    roaming_app_data = configured_directory(name="APPDATA", directory=home / "AppData/Roaming")
    platform_directories: tuple[Path, ...]
    if host_system == "Darwin":
        platform_directories = (home / "Library/Group Containers/2BBY89MBSN.dev.warp/Library/Application Support/dev.warp.Warp-Stable",)
    elif host_system == "Windows":
        platform_directories = (local_app_data / "warp/Warp", roaming_app_data / "warp/Warp")
    else:
        platform_directories = tuple(root / "warp-terminal" for root in xdg.values())
    config_directory = roaming_app_data if host_system == "Windows" else xdg["XDG_CONFIG_HOME"]
    return unique_sandbox_access(
        directories=(home / ".warp", config_directory / "stackops/agents/oz", *platform_directories),
        environment=("WARP_API_KEY", "LOCALAPPDATA", "APPDATA", *XDG_ENVIRONMENT),
        environment_overrides={},
    )


def _headless_command(request: HeadlessRequest) -> str:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import resolve_oz_mcp_config_paths
    from stackops.utils.repos.project import resolve_project_root

    model_arg = ""
    if request.model is not None:
        model_arg = f" --model {quote_for_shell(request.model, is_windows=request.is_windows)}"
    mcp_args: list[str] = []
    for mcp_path in resolve_oz_mcp_config_paths(repo_root=resolve_project_root(current_dir=Path.cwd()), home_dir=Path.home()):
        mcp_args.extend(["--mcp", str(mcp_path)])
    mcp_arg = "".join(f" {quote_for_shell(value, is_windows=request.is_windows)}" for value in mcp_args)
    return f"oz agent run{model_arg}{mcp_arg} --prompt {request.prompt_content_expr}"


def _sandboxed_prompt(request: SandboxedPromptRequest) -> SandboxedPromptPlan:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import resolve_oz_mcp_config_paths
    from stackops.utils.repos.project import resolve_project_root
    from stackops.utils.sandbox.containers import container_path

    command = ["oz", "agent", "run"]
    mcp_paths = tuple(resolve_oz_mcp_config_paths(repo_root=resolve_project_root(current_dir=Path.cwd()), home_dir=Path.home()))
    for path in mcp_paths:
        command.extend(["--mcp", container_path(path, is_windows=request.is_windows) if request.container else str(path)])
    command.extend(["--prompt", request.prompt_text])
    return SandboxedPromptPlan(command=command, input_paths=mcp_paths, access=request.access, output_filter=None)


def _sandbox_requirement(container: bool) -> None:
    if container and not os.environ.get("WARP_API_KEY"):
        raise ValueError("Containerized oz requires WARP_API_KEY; host Warp keychain authentication is unavailable inside the container.")


def _mcp_user_path(home_dir: Path) -> Path:
    if platform.system() == "Windows":
        return home_dir / "AppData" / "Roaming" / "stackops" / "agents" / "oz" / "mcp.json"
    return home_dir / ".config" / "stackops" / "agents" / "oz" / "mcp.json"


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_oz_mcp_file

    write_oz_mcp_file(path=path, resolved_servers=resolved_servers)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="oz",
        installer_app="oz",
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
    browser_skills_agent="warp",
    browser_use_skill_target="agents",
    headless_command=_headless_command,
    interactive_prompt=None,
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=_sandboxed_prompt,
    sandbox_requirement=_sandbox_requirement,
    mcp=McpInstall(workspace_path=lambda repo_root: repo_root / ".warp" / "mcp.json", user_path=_mcp_user_path, write=_write_mcp),
    parallel_launch=None,
)
