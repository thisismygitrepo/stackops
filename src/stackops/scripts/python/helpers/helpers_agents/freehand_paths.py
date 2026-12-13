import os
from pathlib import Path


def resolve_freehand_home(*, home_dir: Path) -> Path:
    configured = os.environ.get("FREEHAND_HOME", "").strip()
    return Path(configured).expanduser() if configured else home_dir / ".freehand"


def link_freehand_user_skills(*, home_dir: Path) -> None:
    # Freehand reads user skills only from its own home, while user-scope installs go to the shared ~/.agents/skills.
    shared_skills = home_dir / ".agents" / "skills"
    freehand_skills = resolve_freehand_home(home_dir=home_dir) / "skills"
    if freehand_skills.is_symlink() and os.readlink(freehand_skills) == str(shared_skills):
        return
    if freehand_skills.is_symlink() or freehand_skills.exists():
        raise ValueError(
            f"""Freehand already has its own user skill folder at {freehand_skills}, so the shared {shared_skills} cannot be linked in its place. """
            "Move its skills into the shared folder and remove it, or link the installed skill into it yourself."
        )
    freehand_skills.parent.mkdir(parents=True, exist_ok=True)
    freehand_skills.symlink_to(shared_skills, target_is_directory=True)
