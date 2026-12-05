import os
from pathlib import Path
from typing import Final

from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import (
    AgentDescriptor,
    AgentReasoningSupport,
    ConfigAgentDescriptor,
    HeadlessRequest,
    InteractiveSession,
    McpInstall,
    ParallelLaunch,
    SandboxedPromptPlan,
    SandboxedPromptRequest,
    TelemetrySwitch,
)
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import PROVIDER_ENVIRONMENT, configured_directory
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.schemas.fire_agents.fire_agents_types import AI_SPEC
from stackops.utils.sandbox.options import SandboxAccess, SandboxBackend


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.deepseek import deepseek

    return deepseek.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.deepseek import DEFINITION

    return DEFINITION


def _sandbox_access() -> SandboxAccess:
    home = Path.home()
    return SandboxAccess(
        writable_paths=(
            configured_directory(name="DSH_HOME", directory=home / ".dsh"),
            configured_directory(name="DSH_AGENTS_HOME", directory=home / ".agents"),
        ),
        environment_names=("DSH_HOME", "DSH_AGENTS_HOME", "DSH_PERMISSION_MODE", *PROVIDER_ENVIRONMENT),
        environment_overrides={},
    )


def _session_command(initial_prompt: str | None) -> list[str]:
    from stackops.scripts.python.helpers.helpers_agents.deepseek_launch import build_deepseek_command, deepseek_patch_paths

    if initial_prompt is not None:
        raise ValueError("DeepSeek's web interface does not accept an initial CLI prompt; enter it in the web session instead of passing prompt text or --caveman.")
    return build_deepseek_command(profile="web", patch_paths=deepseek_patch_paths(directory=Path.cwd()), container=False, is_windows=False)


def _session_sandbox_read_only_paths(backend: SandboxBackend) -> tuple[Path, ...]:
    from stackops.scripts.python.helpers.helpers_agents.deepseek_launch import deepseek_patch_paths

    if backend in (SandboxBackend.DOCKER, SandboxBackend.PODMAN, SandboxBackend.OPENSHELL):
        raise ValueError("DeepSeek's web interface needs a reachable listening port; use a host sandbox or run-prompt with a container.")
    return deepseek_patch_paths(directory=Path.cwd())


def _headless_command(request: HeadlessRequest) -> str:
    from stackops.scripts.python.helpers.helpers_agents.deepseek_launch import (
        build_deepseek_command, deepseek_patch_paths, render_deepseek_prompt_command,
    )

    if request.model is not None or request.provider is not None:
        raise ValueError("DeepSeek selects its model and provider through settings.yaml or its web interface; CLI overrides are unsupported.")
    command = build_deepseek_command(
        profile="headless", patch_paths=deepseek_patch_paths(directory=Path.cwd()), container=False, is_windows=request.is_windows
    )
    return render_deepseek_prompt_command(command=command, prompt_file=request.prompt_file, is_windows=request.is_windows)


def _sandboxed_prompt(request: SandboxedPromptRequest) -> SandboxedPromptPlan:
    from stackops.scripts.python.helpers.helpers_agents.deepseek_launch import build_deepseek_command, deepseek_patch_paths

    patch_paths = deepseek_patch_paths(directory=Path.cwd())
    command = build_deepseek_command(profile="headless", patch_paths=patch_paths, container=request.container, is_windows=request.is_windows)
    command.extend(["--", "--", request.prompt_text])
    return SandboxedPromptPlan(command=command, input_paths=patch_paths, access=request.access, output_filter=None)


def _mcp_user_path(home_dir: Path) -> Path:
    configured_home = os.environ.get("DSH_HOME", "").strip()
    dsh_home = Path(configured_home).expanduser() if configured_home else home_dir / ".dsh"
    return dsh_home / "cordis.patch.yml"


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.deepseek_mcp import write_deepseek_mcp_config

    write_deepseek_mcp_config(path=path, resolved_servers=resolved_servers)


def _parallel_launcher(*, ai_spec: AI_SPEC, prompt_path: Path, repo_root: Path) -> str:
    from stackops.scripts.python.helpers.helpers_agents.agentic_frameworks.fire_deepseek import fire_deepseek

    return fire_deepseek(ai_spec=ai_spec, prompt_path=prompt_path, repo_root=repo_root)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="deepseek",
        installer_app="deepseek-harness",
        openrouter_zdr="Requires OpenRouter account/API-key enforcement",
        build_configuration=_build_configuration,
        doctor_definition=_doctor_definition,
        sandbox_access=_sandbox_access,
        telemetry=TelemetrySwitch(
            disable_in_host_script=None, sandbox_environment={"DSH_TELEMETRY_DISABLED": "1", "DSH_TELEMETRY_MODE": "DISABLED"},
        ),
        session=InteractiveSession(
            names=("deepseek", "dsh"), build_command=_session_command, sandbox_arguments=(),
            sandbox_read_only_paths=_session_sandbox_read_only_paths,
        ),
        powershell_call_syntax=True,
        headroom=False,
        followup=None,
    ),
    reasoning=AgentReasoningSupport(efforts=(), note="Configure model and reasoning in DeepSeek settings.yaml or its web interface"),
    t3_driver=None,
    add_skill_target=None,
    browser_skills_agent="universal",
    browser_use_skill_target="agents",
    headless_command=_headless_command,
    interactive_prompt=(
        "DeepSeek's web interface does not accept an initial CLI prompt. "
        "Use agents i -a deepseek and enter the prompt in the web session, or omit --interactive."
    ),
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=_sandboxed_prompt,
    sandbox_requirement=None,
    mcp=McpInstall(workspace_path=lambda repo_root: repo_root / ".dsh" / "cordis.patch.yml", user_path=_mcp_user_path, write=_write_mcp),
    parallel_launch=ParallelLaunch(launcher=_parallel_launcher, hosts=("local", "docker"), api_keys=None),
)
