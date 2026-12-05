from pathlib import Path
from typing import Final

from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import (
    AgentDescriptor,
    AgentReasoningSupport,
    ConfigAgentDescriptor,
    HeadlessRequest,
    InteractivePromptRequest,
    McpInstall,
    SandboxedPromptPlan,
    SandboxedPromptRequest,
)
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import XDG_ENVIRONMENT, unique_sandbox_access, xdg_directories
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.agents_shell import quote_for_shell
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.muse import muse

    return muse.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.muse import DEFINITION

    return DEFINITION


def _sandbox_access() -> SandboxAccess:
    xdg = xdg_directories(home=Path.home())
    return unique_sandbox_access(
        directories=(xdg["XDG_CONFIG_HOME"] / "muse", xdg["XDG_DATA_HOME"] / "muse"),
        environment=("META_API_KEY", *XDG_ENVIRONMENT),
        environment_overrides={},
    )


def _headless_command(request: HeadlessRequest) -> str:
    if request.provider is not None:
        raise ValueError("Muse Code only talks to the Meta provider; --provider is unsupported.")
    model_arg = ""
    if request.model is not None:
        model_arg = f" --model {quote_for_shell(request.model, is_windows=request.is_windows)}"
    reasoning_arg = ""
    if request.reasoning_effort is not None:
        reasoning_arg = f" --reasoning-effort {quote_for_shell(request.reasoning_effort, is_windows=request.is_windows)}"
    return f"muse exec --yolo{model_arg}{reasoning_arg} --prompt-file {request.prompt_file_q}"


def _interactive_prompt_command(request: InteractivePromptRequest) -> list[str]:
    command = ["muse"]
    if request.external_sandbox:
        command.append("--disable-sandbox")
    if request.reasoning_effort is not None:
        command.extend(["--reasoning-effort", request.reasoning_effort])
    command.append(request.prompt)
    return command


def _sandboxed_prompt(request: SandboxedPromptRequest) -> SandboxedPromptPlan:
    command = ["muse", "exec", "--yolo"]
    if request.reasoning_effort is not None:
        command.extend(["--reasoning-effort", request.reasoning_effort])
    command.extend(["--prompt-file", request.prompt_argument])
    return SandboxedPromptPlan(command=command, input_paths=(), access=request.access, output_filter=None)


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_muse_settings

    write_muse_settings(path=path, resolved_servers=resolved_servers)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="muse",
        installer_app="muse",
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
    reasoning=AgentReasoningSupport(efforts=("none", "low", "medium", "high", "xhigh"), note=None),
    t3_driver="muse",
    add_skill_target=None,
    browser_skills_agent="universal",
    browser_use_skill_target="agents",
    headless_command=_headless_command,
    interactive_prompt=_interactive_prompt_command,
    sandboxed_prompt_delivery="file",
    sandboxed_prompt=_sandboxed_prompt,
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path="Muse Code documents MCP servers only in its user settings file; install with --scope user",
        user_path=lambda home_dir: home_dir / ".config" / "muse" / "settings.json",
        write=_write_mcp,
    ),
    parallel_launch=None,
)
