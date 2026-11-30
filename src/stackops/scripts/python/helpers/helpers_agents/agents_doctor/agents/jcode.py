from pathlib import Path

from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition, DoctorContext, DoctorOrigin, DoctorResource
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.standard import DoctorPathCandidate, collect_standard_resources, shared_skill_roots
from stackops.scripts.python.helpers.helpers_agents.jcode_paths import resolve_jcode_home


def collect(*, context: DoctorContext) -> tuple[DoctorResource, ...]:
    jcode_home = resolve_jcode_home(home_dir=context.home_directory)
    configurations = (
        DoctorPathCandidate("config.toml", "global", jcode_home / "config.toml", "jcode user configuration and hooks", True, is_mcp=False),
        DoctorPathCandidate("mcp.json", "global", jcode_home / "mcp.json", "jcode user MCP servers", True, is_mcp=True),
        DoctorPathCandidate("mcp.json", "local", context.project_root / ".jcode/mcp.json", "jcode project MCP servers", False, is_mcp=True),
        DoctorPathCandidate(
            ".mcp.json", "local", context.project_root / ".mcp.json", "Claude Code project MCP servers that jcode also loads", False, is_mcp=True,
        ),
    )
    instructions = (
        DoctorPathCandidate("AGENTS.md", "global", context.home_directory / "AGENTS.md", "jcode user guidance", False, is_mcp=False),
        DoctorPathCandidate("prompt-overlay.md", "global", jcode_home / "prompt-overlay.md", "jcode user prompt overlay", False, is_mcp=False),
        DoctorPathCandidate("AGENTS.md", "local", context.project_root / "AGENTS.md", "jcode project guidance", True, is_mcp=False),
        DoctorPathCandidate(
            "prompt-overlay.md", "local", context.project_root / ".jcode/prompt-overlay.md", "jcode project prompt overlay", False, is_mcp=False,
        ),
    )
    skill_roots: tuple[tuple[DoctorOrigin, Path, str], ...] = (
        *shared_skill_roots(context=context),
        ("global", jcode_home / "skills", "jcode user skill"),
        ("local", context.project_root / ".jcode/skills", "jcode project skill"),
        ("local", context.project_root / ".claude/skills", "jcode-scanned Claude project skill"),
    )
    return collect_standard_resources(
        configurations=configurations,
        instructions=instructions,
        instruction_roots=(),
        skill_roots=skill_roots,
        plugin_roots=(),
        plugin_patterns=(),
    )


DEFINITION = DoctorAgentDefinition(
    agent="jcode",
    display_name="jcode",
    executable="jcode",
    version_arguments=("--version",),
    support_level="standard",
    collector=collect,
    notes=(
        "Reports jcode configuration, MCP servers, AGENTS.md guidance, prompt overlays, and skills; "
        "hooks in config.toml and Claude Code user MCP servers that jcode also loads require manual inspection.",
    ),
)
