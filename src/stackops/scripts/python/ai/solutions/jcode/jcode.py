from pathlib import Path

from stackops.scripts.python.ai.initai_artifacts import write_text_artifact
from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.ai.utils.shared import get_generic_instructions_path
from stackops.scripts.python.helpers.helpers_agents.jcode_paths import resolve_jcode_home


def build_configuration(repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    changes: list[ArtifactChange] = []
    if add_instructions:
        change = write_text_artifact(
            repo_root=repo_root,
            path=repo_root / "AGENTS.md",
            content=get_generic_instructions_path().read_text(encoding="utf-8"),
            write_mode="if_missing",
        )
        if change is not None:
            changes.append(change)
    if add_private_config:
        # jcode has no repository setting for telemetry; this marker in its home folder is its permanent opt-out.
        telemetry_opt_out = resolve_jcode_home(home_dir=Path.home()) / "no_telemetry"
        if not telemetry_opt_out.exists():
            telemetry_opt_out.parent.mkdir(parents=True, exist_ok=True)
            telemetry_opt_out.write_text("1", encoding="utf-8")
            changes.append(ArtifactChange(path=telemetry_opt_out, action="created"))
    return tuple(changes)
