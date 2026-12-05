import sys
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
    InteractivePromptRequest,
    InteractiveSession,
    McpInstall,
    ParallelLaunch,
    SandboxedPromptPlan,
    SandboxedPromptRequest,
)
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import PROVIDER_ENVIRONMENT, configured_directory
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.agents_shell import quote_for_shell
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.schemas.fire_agents.fire_agents_types import AI_SPEC
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.pi import pi

    return pi.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.pi import DEFINITION

    return DEFINITION


def _session_command(initial_prompt: str | None) -> list[str]:
    command = ["pi"]
    if initial_prompt is not None:
        command.append(initial_prompt)
    return command


def _followup_command(*, session_id: str, action: FOLLOWUP_ACTION, initial_prompt: str | None) -> list[str]:
    command = ["pi", "--fork" if action == "fork" else "--session", session_id]
    if initial_prompt is not None:
        command.append(initial_prompt)
    return command


_MONITOR_PATH: Final[Path] = Path(__file__).parents[1] / "agents_run_pi_monitor.py"


def _headless_command(request: HeadlessRequest) -> str:
    provider_arg = ""
    if request.provider is not None:
        provider_arg = f" --provider {quote_for_shell(request.provider, is_windows=request.is_windows)}"
    model_arg = ""
    if request.model is not None:
        model_arg = f" --model {quote_for_shell(request.model, is_windows=request.is_windows)}"
    thinking_arg = ""
    if request.reasoning_effort is not None:
        thinking_level = "off" if request.reasoning_effort == "none" else request.reasoning_effort
        thinking_arg = f" --thinking {quote_for_shell(thinking_level, is_windows=request.is_windows)}"
    pi_command = f"pi --mode json{provider_arg}{model_arg}{thinking_arg} -p {request.prompt_content_expr}"
    monitor_invocation = (
        f"{quote_for_shell(sys.executable, is_windows=request.is_windows)} "
        f"{quote_for_shell(str(_MONITOR_PATH), is_windows=request.is_windows)}"
    )
    if request.is_windows:
        return f"{pi_command} | {monitor_invocation}"
    return f"set -o pipefail; {pi_command} | {monitor_invocation}"


def _interactive_prompt_command(request: InteractivePromptRequest) -> list[str]:
    command = ["pi"]
    if request.reasoning_effort is not None:
        command.extend(["--thinking", "off" if request.reasoning_effort == "none" else request.reasoning_effort])
    command.extend(["--", request.prompt])
    return command


def _sandboxed_prompt(request: SandboxedPromptRequest) -> SandboxedPromptPlan:
    command = ["pi", "--mode", "json"]
    if request.reasoning_effort is not None:
        command.extend(["--thinking", "off" if request.reasoning_effort == "none" else request.reasoning_effort])
    command.extend(["-p", request.prompt_text])
    return SandboxedPromptPlan(command=command, input_paths=(), access=request.access, output_filter=[sys.executable, str(_MONITOR_PATH)])


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_pi_mcp_adapter_config

    write_pi_mcp_adapter_config(path=path, resolved_servers=resolved_servers)


def _parallel_launcher(*, ai_spec: AI_SPEC, prompt_path: Path, repo_root: Path) -> str:
    from stackops.scripts.python.helpers.helpers_agents.agentic_frameworks.fire_pi import fire_pi

    return fire_pi(ai_spec=ai_spec, prompt_path=prompt_path, repo_root=repo_root)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="pi",
        installer_app="pi",
        openrouter_zdr="OpenRouter provider request policy extension",
        build_configuration=_build_configuration,
        doctor_definition=_doctor_definition,
        sandbox_access=lambda: SandboxAccess(
            writable_paths=(configured_directory(name="PI_CODING_AGENT_DIR", directory=Path.home() / ".pi/agent"),),
            environment_names=("PI_CODING_AGENT_DIR", *PROVIDER_ENVIRONMENT),
            environment_overrides={},
        ),
        telemetry=None,
        session=InteractiveSession(
            names=("pi", "p"), build_command=_session_command, sandbox_arguments=(), sandbox_read_only_paths=None,
        ),
        powershell_call_syntax=False,
        headroom=False,
        followup=FollowupSupport(display_name="Pi", labels=("pi",), fork=True, build_command=_followup_command),
    ),
    reasoning=AgentReasoningSupport(
        efforts=("none", "low", "medium", "high", "xhigh"),
        note="StackOps none maps to Pi --thinking off",
    ),
    t3_driver="pi",
    add_skill_target=None,
    browser_skills_agent="pi",
    browser_use_skill_target="agents",
    headless_command=_headless_command,
    interactive_prompt=_interactive_prompt_command,
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=_sandboxed_prompt,
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path=lambda repo_root: repo_root / ".pi" / "mcp.json",
        user_path=lambda home_dir: home_dir / ".pi" / "agent" / "mcp.json",
        write=_write_mcp,
    ),
    parallel_launch=ParallelLaunch(launcher=_parallel_launcher, hosts=("docker",), api_keys=None),
)
