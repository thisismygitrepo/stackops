import json
from pathlib import Path
from typing import cast

from stackops.scripts.python.ai.initai_artifacts import write_text_artifact
from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.ai.utils.shared import get_generic_instructions_path
from stackops.scripts.python.helpers.helpers_agents.freehand_paths import resolve_freehand_home
from stackops.scripts.python.helpers.helpers_agents.freehand_settings import read_freehand_settings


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
        # Freehand has no repository settings and leaves a repository's AGENTS.md and skills out of every session
        # until its user settings record the repository as trusted. A recorded answer, either way, is kept.
        settings_path = resolve_freehand_home(home_dir=Path.home()) / "config.json"
        settings = read_freehand_settings(path=settings_path)
        recorded = settings.get("projects")
        projects = cast(dict[str, object], recorded) if isinstance(recorded, dict) else {}
        if str(repo_root) not in projects:
            settings["projects"] = {**projects, str(repo_root): "trusted"}
            settings_existed = settings_path.exists()
            settings_path.parent.mkdir(parents=True, exist_ok=True)
            settings_path.write_text(json.dumps(settings, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
            changes.append(ArtifactChange(path=settings_path, action="written" if settings_existed else "created"))
    return tuple(changes)
