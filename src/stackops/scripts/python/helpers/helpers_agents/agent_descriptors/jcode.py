from pathlib import Path
from typing import Final

from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import (
    AgentDescriptor,
    AgentReasoningSupport,
    ConfigAgentDescriptor,
    FOLLOWUP_ACTION,
    FollowupSupport,
    HeadlessRequest,
    InteractiveSession,
    McpInstall,
    ParallelLaunch,
    SandboxedPromptPlan,
    SandboxedPromptRequest,
    TelemetrySwitch,
)
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import PROVIDER_ENVIRONMENT, configured_directory, unique_sandbox_access
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.jcode_paths import resolve_jcode_home
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.schemas.fire_agents.fire_agents_types import AI_SPEC
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.jcode import jcode

    return jcode.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.jcode import DEFINITION

    return DEFINITION


def _sandbox_access() -> SandboxAccess:
    directories = (configured_directory(name="JCODE_HOME", directory=Path.home() / ".jcode"),)
    return unique_sandbox_access(
        directories=directories,
        environment=("JCODE_HOME", "JCODE_RUNTIME_DIR", "JCODE_NO_TELEMETRY", *PROVIDER_ENVIRONMENT),
        # A private runtime directory keeps a sandboxed jcode from attaching to the background server running outside the sandbox.
        environment_overrides={"JCODE_RUNTIME_DIR": str(directories[0] / "sandbox-runtime")},
    )


def _disable_telemetry_in_host_script(*, script: str, is_windows: bool) -> str:
    from stackops.scripts.python.helpers.helpers_agents.jcode_launch import disable_jcode_telemetry

    return disable_jcode_telemetry(script=script, is_windows=is_windows)


def _session_command(initial_prompt: str | None) -> list[str]:
    if initial_prompt is not None:
        raise ValueError("jcode's terminal interface does not accept an initial CLI prompt; enter it in the session instead of passing prompt text or --caveman.")
    return ["jcode"]


def _followup_command(*, session_id: str, action: FOLLOWUP_ACTION, initial_prompt: str | None) -> list[str]:
    if initial_prompt is not None:
        raise ValueError("jcode's terminal interface does not accept an initial CLI prompt; enter it in the resumed session.")
    return ["jcode", "--resume", session_id]


def _headless_command(request: HeadlessRequest) -> str:
    from stackops.scripts.python.helpers.helpers_agents.jcode_launch import build_jcode_command, render_jcode_prompt_command

    command = build_jcode_command(model=request.model, provider=request.provider, headless=True)
    return render_jcode_prompt_command(command=command, prompt_file=request.prompt_file, is_windows=request.is_windows)


def _sandboxed_prompt(request: SandboxedPromptRequest) -> SandboxedPromptPlan:
    from stackops.scripts.python.helpers.helpers_agents.jcode_launch import build_jcode_command

    return SandboxedPromptPlan(
        command=[*build_jcode_command(model=None, provider=None, headless=True), request.prompt_text],
        input_paths=(), access=request.access, output_filter=None,
    )


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.jcode_mcp import write_jcode_mcp_config

    write_jcode_mcp_config(path=path, resolved_servers=resolved_servers)


def _parallel_launcher(*, ai_spec: AI_SPEC, prompt_path: Path, repo_root: Path) -> str:
    from stackops.scripts.python.helpers.helpers_agents.agentic_frameworks.fire_jcode import fire_jcode

    return fire_jcode(ai_spec=ai_spec, prompt_path=prompt_path, repo_root=repo_root)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="jcode",
        installer_app="jcode",
        openrouter_zdr="Requires OpenRouter account/API-key enforcement",
        build_configuration=_build_configuration,
        doctor_definition=_doctor_definition,
        sandbox_access=_sandbox_access,
        telemetry=TelemetrySwitch(
            disable_in_host_script=_disable_telemetry_in_host_script, sandbox_environment={"JCODE_NO_TELEMETRY": "1"},
        ),
        session=InteractiveSession(
            names=("jcode", "j"), build_command=_session_command, sandbox_arguments=(), sandbox_read_only_paths=None,
        ),
        powershell_call_syntax=True,
        headroom=False,
        followup=FollowupSupport(display_name="jcode", labels=("jcode",), fork=False, build_command=_followup_command),
    ),
    reasoning=AgentReasoningSupport(efforts=(), note="jcode has no CLI reasoning flag; set reasoning effort in its config.toml"),
    t3_driver=None,
    add_skill_target="codex",
    browser_skills_agent="codex",
    browser_use_skill_target="agents",
    headless_command=_headless_command,
    interactive_prompt=(
        "jcode's terminal interface does not accept an initial CLI prompt. "
        "Use agents i -a jcode and enter the prompt in the session, or omit --interactive."
    ),
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=_sandboxed_prompt,
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path=lambda repo_root: repo_root / ".jcode" / "mcp.json",
        user_path=lambda home_dir: resolve_jcode_home(home_dir=home_dir) / "mcp.json",
        write=_write_mcp,
    ),
    parallel_launch=ParallelLaunch(launcher=_parallel_launcher, hosts=("local", "docker"), api_keys=None),
)
