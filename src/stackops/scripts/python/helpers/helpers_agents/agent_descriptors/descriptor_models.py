from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Protocol, TypeAlias

from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.helpers.helpers_agents.agents_browser_constants import BrowserUseSkillTarget
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.sandbox.options import SandboxAccess, SandboxBackend
from stackops.utils.schemas.fire_agents.fire_agents_types import AI_SPEC, CONFIG_AGENTS, HOST, INTERACTIVE_AGENT, PROVIDER, ReasoningEffort


T3Driver: TypeAlias = Literal["claudeAgent", "codex", "cursor", "opencode", "pi", "muse", "antigravity"]
type FOLLOWUP_ACTION = Literal["resume", "fork"]
type SANDBOXED_PROMPT_DELIVERY = Literal["text", "file", "stdin"]


@dataclass(frozen=True, slots=True)
class AgentReasoningSupport:
    efforts: tuple[ReasoningEffort, ...]
    note: str | None


class ConfigurationBuilder(Protocol):
    def __call__(self, *, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]: ...


class HostScriptWrapper(Protocol):
    def __call__(self, *, script: str, is_windows: bool) -> str: ...


class FollowupCommandBuilder(Protocol):
    def __call__(self, *, session_id: str, action: FOLLOWUP_ACTION, initial_prompt: str | None) -> list[str]: ...


class McpWriter(Protocol):
    def __call__(self, *, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None: ...


class ParallelLauncher(Protocol):
    def __call__(self, *, ai_spec: AI_SPEC, prompt_path: Path, repo_root: Path) -> str: ...


@dataclass(frozen=True, slots=True)
class TelemetrySwitch:
    # Applied to the host scripts assembled from an argument list (run-interactive and follow-up sessions).
    disable_in_host_script: HostScriptWrapper | None
    # Forced inside every sandbox, on top of the agent's own sandbox environment.
    sandbox_environment: dict[str, str]


@dataclass(frozen=True, slots=True)
class InteractiveSession:
    names: tuple[INTERACTIVE_AGENT, ...]
    build_command: Callable[[str | None], list[str]]
    sandbox_arguments: tuple[str, ...]
    sandbox_read_only_paths: Callable[[SandboxBackend], tuple[Path, ...]] | None


@dataclass(frozen=True, slots=True)
class FollowupSupport:
    display_name: str
    labels: tuple[str, ...]
    fork: bool
    build_command: FollowupCommandBuilder


@dataclass(frozen=True, slots=True)
class HeadlessRequest:
    prompt_file: Path
    # The prompt file quoted for the host shell, and a shell expression that expands to its text.
    prompt_file_q: str
    prompt_content_expr: str
    reasoning_effort: ReasoningEffort | None
    model: str | None
    provider: PROVIDER | None
    is_windows: bool


@dataclass(frozen=True, slots=True)
class InteractivePromptRequest:
    prompt: str
    reasoning_effort: ReasoningEffort | None
    external_sandbox: bool


@dataclass(frozen=True, slots=True)
class SandboxedPromptRequest:
    # One of the two is filled, by the agent's delivery: the prompt text, or the prompt file as the sandbox sees it.
    prompt_text: str
    prompt_argument: str
    reasoning_effort: ReasoningEffort | None
    backend: SandboxBackend
    container: bool
    is_windows: bool
    access: SandboxAccess


@dataclass(frozen=True, slots=True)
class SandboxedPromptPlan:
    command: list[str]
    input_paths: tuple[Path, ...]
    access: SandboxAccess
    # A command the sandboxed output is piped through on the host.
    output_filter: list[str] | None


@dataclass(frozen=True, slots=True)
class McpInstall:
    # A path under the repository, or the reason the agent takes no workspace MCP configuration.
    workspace_path: Callable[[Path], Path] | str
    user_path: Callable[[Path], Path]
    write: McpWriter


@dataclass(frozen=True, slots=True)
class ParallelApiKeys:
    display_name: str
    # None: the keys of the provider given on the command line, which is then required.
    fixed_provider: PROVIDER | None
    required: bool
    environment_name: str
    environment_hosts: tuple[HOST, ...]


@dataclass(frozen=True, slots=True)
class ParallelLaunch:
    launcher: ParallelLauncher
    # Hosts on which the launcher replaces the headless command. The docker host is offered only when listed here.
    hosts: tuple[HOST, ...]
    api_keys: ParallelApiKeys | None


@dataclass(frozen=True, slots=True)
class ConfigAgentDescriptor:
    name: CONFIG_AGENTS
    installer_app: str
    openrouter_zdr: str | None
    build_configuration: ConfigurationBuilder
    doctor_definition: Callable[[], DoctorAgentDefinition]
    sandbox_access: Callable[[], SandboxAccess]
    telemetry: TelemetrySwitch | None
    session: InteractiveSession | None
    powershell_call_syntax: bool
    headroom: bool
    followup: FollowupSupport | None


@dataclass(frozen=True, slots=True)
class AgentDescriptor:
    config: ConfigAgentDescriptor
    reasoning: AgentReasoningSupport
    t3_driver: T3Driver | None
    add_skill_target: str | None
    browser_skills_agent: str | None
    browser_use_skill_target: BrowserUseSkillTarget
    headless_command: Callable[[HeadlessRequest], str]
    # A command builder, the reason this agent cannot take a prepared prompt in its chat, or None when it has no chat launch here.
    interactive_prompt: Callable[[InteractivePromptRequest], list[str]] | str | None
    sandboxed_prompt_delivery: SANDBOXED_PROMPT_DELIVERY
    sandboxed_prompt: Callable[[SandboxedPromptRequest], SandboxedPromptPlan]
    # Receives whether the sandbox is a container; raises when the agent cannot run in it.
    sandbox_requirement: Callable[[bool], None] | None
    mcp: McpInstall
    # None: the headless command on the local host only.
    parallel_launch: ParallelLaunch | None
