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
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import configured_directory
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.cortex_paths import resolve_cortex_home
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.schemas.fire_agents.fire_agents_types import AI_SPEC
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.cortex import cortex

    return cortex.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.cortex import DEFINITION

    return DEFINITION


def _session_command(initial_prompt: str | None) -> list[str]:
    from stackops.scripts.python.helpers.helpers_agents.cortex_launch import build_cortex_command, cortex_prompt_argument

    command = build_cortex_command(model=None, provider=None, reasoning_effort=None, directory=Path.cwd())
    if initial_prompt is not None:
        command.extend(["--", cortex_prompt_argument(prompt=initial_prompt, is_windows=platform.system() == "Windows")])
    return command


def _headless_command(request: HeadlessRequest) -> str:
    from stackops.scripts.python.helpers.helpers_agents.cortex_launch import build_cortex_command, render_cortex_prompt_command

    command = build_cortex_command(model=request.model, provider=request.provider, reasoning_effort=request.reasoning_effort, directory=Path.cwd())
    return render_cortex_prompt_command(command=command, prompt_file=request.prompt_file, is_windows=request.is_windows)


def _interactive_prompt_command(request: InteractivePromptRequest) -> list[str]:
    from stackops.scripts.python.helpers.helpers_agents.cortex_launch import build_cortex_command, cortex_prompt_argument

    command = build_cortex_command(model=None, provider=None, reasoning_effort=request.reasoning_effort, directory=Path.cwd())
    command.extend(["--", cortex_prompt_argument(prompt=request.prompt, is_windows=platform.system() == "Windows")])
    return command


def _sandboxed_prompt(request: SandboxedPromptRequest) -> SandboxedPromptPlan:
    from stackops.scripts.python.helpers.helpers_agents.cortex_launch import build_cortex_command

    command = build_cortex_command(model=None, provider=None, reasoning_effort=request.reasoning_effort, directory=Path.cwd())
    command.extend(["-p", request.prompt_text])
    return SandboxedPromptPlan(command=command, input_paths=(), access=request.access, output_filter=None)


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_cortex_mcp_config

    write_cortex_mcp_config(path=path, scope=scope, resolved_servers=resolved_servers)


def _parallel_launcher(*, ai_spec: AI_SPEC, prompt_path: Path, repo_root: Path) -> str:
    from stackops.scripts.python.helpers.helpers_agents.agentic_frameworks.fire_cortex import fire_cortex

    return fire_cortex(ai_spec=ai_spec, prompt_path=prompt_path, repo_root=repo_root)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="cortex",
        installer_app="cortex",
        openrouter_zdr=None,
        build_configuration=_build_configuration,
        doctor_definition=_doctor_definition,
        sandbox_access=lambda: SandboxAccess(
            writable_paths=(configured_directory(name="SNOWFLAKE_HOME", directory=Path.home() / ".snowflake"),),
            environment_names=(
                "SNOWFLAKE_HOME", "SNOWFLAKE_ACCOUNT", "SNOWFLAKE_USER", "SNOWFLAKE_PASSWORD", "SNOWFLAKE_PRIVATE_KEY_RAW",
                "SNOWFLAKE_AUTHENTICATOR", "SNOWFLAKE_TOKEN", "SNOWFLAKE_ROLE", "SNOWFLAKE_WAREHOUSE", "SNOWFLAKE_DATABASE", "SNOWFLAKE_SCHEMA",
                "CORTEX_AGENT_MODEL", "CORTEX_ENABLE_MEMORY", "COCO_DANGEROUS_MODE_REQUIRE_SQL_WRITE_PERMISSION", "COCO_LOG_LEVEL", "COCO_DEBUG",
            ),
            environment_overrides={},
        ),
        telemetry=None,
        session=InteractiveSession(
            names=("cortex",), build_command=_session_command, sandbox_arguments=(), sandbox_read_only_paths=None,
        ),
        powershell_call_syntax=True,
        headroom=False,
        followup=None,
    ),
    reasoning=AgentReasoningSupport(efforts=("low", "medium", "high", "xhigh"), note="StackOps xhigh maps to Cortex --effort max"),
    t3_driver=None,
    add_skill_target=None,
    browser_skills_agent="cortex",
    browser_use_skill_target="agents",
    headless_command=_headless_command,
    interactive_prompt=_interactive_prompt_command,
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=_sandboxed_prompt,
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path=lambda repo_root: repo_root / ".cortex" / "mcp.json",
        user_path=lambda home_dir: resolve_cortex_home(home_dir=home_dir) / "mcp.json",
        write=_write_mcp,
    ),
    parallel_launch=ParallelLaunch(launcher=_parallel_launcher, hosts=("local", "docker"), api_keys=None),
)
