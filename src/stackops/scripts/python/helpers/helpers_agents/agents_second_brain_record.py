import json
from dataclasses import dataclass
from pathlib import Path
from typing import cast

from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_bundle import write_text_in_place
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_bundle_constants import RECORD_KEYS, RECORD_PARTS


@dataclass(frozen=True, slots=True)
class InstallRecord:
    layout: int
    stackops: str
    files: dict[str, str]


@dataclass(frozen=True, slots=True)
class RecordProblem:
    message: str


def read_install_record(*, second_brain_root: Path) -> InstallRecord | RecordProblem | None:
    record_path = second_brain_root.joinpath(*RECORD_PARTS)
    if not record_path.exists():
        return None
    problem = RecordProblem(
        message=f"""{record_path} is not an install record that StackOps wrote. Repair it or delete it, then run the command again."""
    )
    try:
        loaded: object = json.loads(record_path.read_bytes().decode("utf-8"))
    except ValueError:
        return problem
    if not isinstance(loaded, dict):
        return problem
    record = cast(dict[str, object], loaded)
    if frozenset(record) != RECORD_KEYS:
        return problem
    layout, stackops, files = record["layout"], record["stackops"], record["files"]
    if isinstance(layout, bool) or not isinstance(layout, int) or not isinstance(stackops, str) or not isinstance(files, dict):
        return problem
    hashes = cast(dict[object, object], files)
    if not all(isinstance(path, str) and isinstance(text_hash, str) for path, text_hash in hashes.items()):
        return problem
    return InstallRecord(layout=layout, stackops=stackops, files=cast(dict[str, str], files))


def write_install_record(*, second_brain_root: Path, record: InstallRecord) -> None:
    payload = {"layout": record.layout, "stackops": record.stackops, "files": dict(sorted(record.files.items()))}
    write_text_in_place(path=second_brain_root.joinpath(*RECORD_PARTS), text=f"""{json.dumps(payload, indent=2)}\n""")
