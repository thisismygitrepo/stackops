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
    ParallelApiKeys,
    ParallelLaunch,
    SandboxedPromptPlan,
)
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import (
    PROVIDER_ENVIRONMENT,
    XDG_ENVIRONMENT,
    configured_directory,
    unique_sandbox_access,
    xdg_directories,
)
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.agentic_frameworks.fire_crush import CRUSH_API_KEY_ENV
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.schemas.fire_agents.fire_agents_types import AI_SPEC
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.crush import crush

    return crush.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.crush import DEFINITION

    return DEFINITION


def _sandbox_access() -> SandboxAccess:
    home = Path.home()
    xdg = xdg_directories(home=home)
    data_directory = xdg["XDG_DATA_HOME"] / "crush"
    cache_directory = xdg["XDG_CACHE_HOME"] / "crush"
    if platform.system() == "Windows":
        local_app_data = configured_directory(name="LOCALAPPDATA", directory=home / "AppData/Local")
        if not os.environ.get("XDG_DATA_HOME", "").strip():
            data_directory = local_app_data / "crush"
        if not os.environ.get("XDG_CACHE_HOME", "").strip():
            cache_directory = local_app_data / "crush/cache"
    config_directory = configured_directory(name="CRUSH_GLOBAL_CONFIG", directory=xdg["XDG_CONFIG_HOME"] / "crush")
    directories = (
        config_directory, configured_directory(name="CRUSH_GLOBAL_DATA", directory=data_directory),
        configured_directory(name="CRUSH_CACHE_DIR", directory=cache_directory),
        configured_directory(name="CRUSH_SKILLS_DIR", directory=config_directory / "skills"),
    )
    return unique_sandbox_access(
        directories=directories,
        environment=(
            "CRUSH_GLOBAL_CONFIG", "CRUSH_GLOBAL_DATA", "CRUSH_CACHE_DIR", "CRUSH_SKILLS_DIR", "LOCALAPPDATA",
            "HYPER_API_KEY", "VERCEL_API_KEY", *XDG_ENVIRONMENT, *PROVIDER_ENVIRONMENT,
        ),
        environment_overrides=dict(zip(
            ("CRUSH_GLOBAL_CONFIG", "CRUSH_GLOBAL_DATA", "CRUSH_CACHE_DIR", "CRUSH_SKILLS_DIR"),
            (str(directory) for directory in directories), strict=True,
        )),
    )


def _mcp_user_path(home_dir: Path) -> Path:
    if platform.system() == "Windows":
        return home_dir / "AppData" / "Local" / "crush" / "crush.json"
    return home_dir / ".config" / "crush" / "crush.json"


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_crush_config

    write_crush_config(path=path, resolved_servers=resolved_servers)


def _parallel_launcher(*, ai_spec: AI_SPEC, prompt_path: Path, repo_root: Path) -> str:
    from stackops.scripts.python.helpers.helpers_agents.agentic_frameworks.fire_crush import fire_crush

    return fire_crush(ai_spec=ai_spec, prompt_path=prompt_path, repo_root=repo_root)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="crush",
        installer_app="crush",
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
    browser_skills_agent="crush",
    browser_use_skill_target="agents",
    headless_command=lambda request: f"crush run {request.prompt_file_q}",
    interactive_prompt=None,
    sandboxed_prompt_delivery="file",
    sandboxed_prompt=lambda request: SandboxedPromptPlan(
        command=["crush", "run", request.prompt_argument], input_paths=(), access=request.access, output_filter=None,
    ),
    sandbox_requirement=None,
    mcp=McpInstall(workspace_path=lambda repo_root: repo_root / ".crush.json", user_path=_mcp_user_path, write=_write_mcp),
    parallel_launch=ParallelLaunch(
        launcher=_parallel_launcher,
        hosts=("docker",),
        api_keys=ParallelApiKeys(
            display_name="Crush", fixed_provider=None, required=True, environment_name=CRUSH_API_KEY_ENV, environment_hosts=("docker",),
        ),
    ),
)
