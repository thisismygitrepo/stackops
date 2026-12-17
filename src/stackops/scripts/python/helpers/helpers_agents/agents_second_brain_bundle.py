import hashlib
import os
import stat
from dataclasses import dataclass
from importlib.resources import as_file, files
from pathlib import Path, PurePosixPath

from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_bundle_constants import (
    BESIDE_MARK,
    BLOCK_BEGIN,
    BLOCK_END,
    BUNDLE_FOLDER,
    BUNDLE_PACKAGE,
)


@dataclass(frozen=True, slots=True)
class MarkedText:
    before: str
    block: str
    after: str


@dataclass(frozen=True, slots=True)
class UnmarkedText:
    text: str


@dataclass(frozen=True, slots=True)
class DamagedText:
    reason: str


def read_bundled_files() -> dict[str, str]:
    with as_file(files(BUNDLE_PACKAGE).joinpath(BUNDLE_FOLDER)) as bundle_path:
        return {
            path.relative_to(bundle_path).as_posix(): path.read_bytes().decode("utf-8").replace("\r\n", "\n")
            for path in sorted(bundle_path.rglob("*"))
            if path.is_file() and not any(part.startswith(".") or part == "__pycache__" for part in path.relative_to(bundle_path).parts)
        }


def text_hash(*, text: str) -> str:
    return hashlib.sha256(text.replace("\r\n", "\n").encode("utf-8")).hexdigest()


def beside_path(*, relative_path: str) -> str:
    path = PurePosixPath(relative_path)
    return path.with_name(f"""{path.stem}{BESIDE_MARK}{path.suffix}""").as_posix()


def read_block(*, text: str) -> MarkedText | UnmarkedText | DamagedText:
    normal_text = text.replace("\r\n", "\n")
    lines = normal_text.split("\n")
    begins = [index for index, line in enumerate(lines) if line == BLOCK_BEGIN]
    ends = [index for index, line in enumerate(lines) if line == BLOCK_END]
    if not begins and not ends:
        return UnmarkedText(text=normal_text)
    if not ends:
        return DamagedText(reason=f"""the line {BLOCK_END} is missing""")
    if not begins:
        return DamagedText(reason=f"""the line {BLOCK_BEGIN} is missing""")
    if len(begins) > 1 or len(ends) > 1:
        return DamagedText(reason="a marker line is there more than once")
    if ends[0] < begins[0]:
        return DamagedText(reason=f"""the line {BLOCK_END} comes before the line {BLOCK_BEGIN}""")
    return MarkedText(
        before="".join(f"""{line}\n""" for line in lines[: begins[0]]),
        block="".join(f"""{line}\n""" for line in lines[begins[0] + 1 : ends[0]]),
        after="\n".join(lines[ends[0] + 1 :]),
    )


def compose_block_file(*, before: str, shipped: str, after: str) -> str:
    return f"""{before}{BLOCK_BEGIN}\n{shipped.removesuffix("\n")}\n{BLOCK_END}\n{after}"""


def write_text_in_place(*, path: Path, text: str) -> None:
    real_path = Path(os.path.realpath(path))
    real_path.parent.mkdir(parents=True, exist_ok=True)
    scratch = real_path.with_name(f"""{real_path.name}.stackops-writing""")
    scratch.write_bytes(text.encode("utf-8"))
    if real_path.exists():
        scratch.chmod(stat.S_IMODE(real_path.stat().st_mode))
    os.replace(scratch, real_path)
