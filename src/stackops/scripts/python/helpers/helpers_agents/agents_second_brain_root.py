import os
from pathlib import Path

from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_bundle_constants import (
    DEFAULT_SECOND_BRAIN_PARTS,
    SECOND_BRAIN_ENVIRONMENT_VARIABLE,
)


def resolve_second_brain_root(*, path: Path | None) -> Path:
    if path is not None:
        return Path(os.path.abspath(path.expanduser()))
    named = os.environ.get(SECOND_BRAIN_ENVIRONMENT_VARIABLE, "")
    if named != "":
        return Path(os.path.abspath(Path(named).expanduser()))
    return Path.home().joinpath(*DEFAULT_SECOND_BRAIN_PARTS)
