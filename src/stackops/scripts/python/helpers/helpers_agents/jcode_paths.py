import os
from pathlib import Path


def resolve_jcode_home(*, home_dir: Path) -> Path:
    configured = os.environ.get("JCODE_HOME", "").strip()
    return Path(configured).expanduser() if configured else home_dir / ".jcode"
