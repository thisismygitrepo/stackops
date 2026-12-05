import platform
from pathlib import Path
from typing import Final

from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import (
    AgentDescriptor,
    AgentReasoningSupport,
    ConfigAgentDescriptor,
    HeadlessRequest,
    InteractivePromptRequest,
    InteractiveSession,
    McpInstall,
    ParallelLaunch,
    SandboxedPromptPlan,
    SandboxedPromptRequest,
)
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import (
    PROVIDER_ENVIRONMENT,
    XDG_ENVIRONMENT,
    configured_directory,
    unique_sandbox_access,
    xdg_directories,
)
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.maki_paths import resolve_maki_config_directory
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.schemas.fire_agents.fire_agents_types import AI_SPEC
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.maki import maki

    return maki.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.maki import DEFINITION

    return DEFINITION


def _sandbox_access() -> SandboxAccess:
    home = Path.home()
    xdg = xdg_directories(home=home)
    environment_overrides: dict[str, str] = {}
    directories: tuple[Path, ...]
    if platform.system() == "Windows":
        local_app_data = configured_directory(name="LOCALAPPDATA", directory=home / "AppData/Local")
        roaming_app_data = configured_directory(name="APPDATA", directory=home / "AppData/Roaming")
        directories = (roaming_app_data / "maki", local_app_data / "maki", roaming_app_data.parent / "logs/maki")
        environment_overrides = {
            "XDG_CONFIG_HOME": str(roaming_app_data),
            "XDG_DATA_HOME": str(roaming_app_data),
            "XDG_STATE_HOME": str(roaming_app_data),
            "XDG_CACHE_HOME": str(local_app_data),
        }
    else:
        directories = (
            *(root / "maki" for root in xdg.values()),
            xdg["XDG_STATE_HOME"].parent / "logs/maki",
        )
    return unique_sandbox_access(
        directories=directories,
        environment=("APPDATA", "LOCALAPPDATA", *XDG_ENVIRONMENT, *PROVIDER_ENVIRONMENT),
        environment_overrides=environment_overrides,
    )


def _session_command(initial_prompt: str | None) -> list[str]:
    from stackops.scripts.python.helpers.helpers_agents.maki_launch import build_maki_command

    command = build_maki_command(model=None, provider=None)
    if initial_prompt is not None:
        command.extend(["--", initial_prompt])
    return command


def _headless_command(request: HeadlessRequest) -> str:
    from stackops.scripts.python.helpers.helpers_agents.maki_launch import build_maki_command, render_maki_prompt_command

    command = build_maki_command(model=request.model, provider=request.provider)
    return render_maki_prompt_command(command=command, prompt_file=request.prompt_file, is_windows=request.is_windows)


def _interactive_prompt_command(request: InteractivePromptRequest) -> list[str]:
    from stackops.scripts.python.helpers.helpers_agents.maki_launch import build_maki_command

    command = build_maki_command(model=None, provider=None)
    if request.external_sandbox:
        command.append("--trust")
    command.extend(["--", request.prompt])
    return command


def _sandboxed_prompt(request: SandboxedPromptRequest) -> SandboxedPromptPlan:
    from stackops.scripts.python.helpers.helpers_agents.maki_launch import build_maki_command

    command = build_maki_command(model=None, provider=None)
    command.extend(["--trust", "--print", "--", request.prompt_text])
    return SandboxedPromptPlan(command=command, input_paths=(), access=request.access, output_filter=None)


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.maki_mcp import write_maki_mcp_config

    write_maki_mcp_config(path=path, resolved_servers=resolved_servers)


def _parallel_launcher(*, ai_spec: AI_SPEC, prompt_path: Path, repo_root: Path) -> str:
    from stackops.scripts.python.helpers.helpers_agents.agentic_frameworks.fire_maki import fire_maki

    return fire_maki(ai_spec=ai_spec, prompt_path=prompt_path, repo_root=repo_root)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="maki",
        installer_app="maki",
        openrouter_zdr="Requires OpenRouter account/API-key enforcement",
        build_configuration=_build_configuration,
        doctor_definition=_doctor_definition,
        sandbox_access=_sandbox_access,
        telemetry=None,
        session=InteractiveSession(
            names=("maki",), build_command=_session_command, sandbox_arguments=("--trust",), sandbox_read_only_paths=None,
        ),
        powershell_call_syntax=True,
        headroom=False,
        followup=None,
    ),
    reasoning=AgentReasoningSupport(efforts=(), note="Configure always_thinking in Maki init.lua; CLI reasoning flags are ignored"),
    t3_driver=None,
    add_skill_target="codex",
    browser_skills_agent="codex",
    browser_use_skill_target="agents",
    headless_command=_headless_command,
    interactive_prompt=_interactive_prompt_command,
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=_sandboxed_prompt,
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path=lambda repo_root: repo_root / ".maki" / "mcp.toml",
        user_path=lambda home_dir: resolve_maki_config_directory(home_dir=home_dir) / "mcp.toml",
        write=_write_mcp,
    ),
    parallel_launch=ParallelLaunch(launcher=_parallel_launcher, hosts=("local", "docker"), api_keys=None),
)
