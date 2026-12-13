import json
from pathlib import Path
from typing import cast


def read_freehand_settings(*, path: Path) -> dict[str, object]:
    if not path.is_file() or not path.read_text(encoding="utf-8").strip():
        return {}
    parsed: object = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(parsed, dict):
        raise ValueError(f"""Freehand settings must contain a JSON object: {path}""")
    return cast(dict[str, object], parsed)
