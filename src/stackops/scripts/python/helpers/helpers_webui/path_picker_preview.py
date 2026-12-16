import codecs
import csv
import io
from pathlib import Path
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_agents.agents_doctor.hooks.paths import permitted_resource_path
from stackops.scripts.python.helpers.helpers_webui.path_picker_browse import PickerProblem
from stackops.scripts.python.helpers.helpers_webui.path_picker_constants import (
    PREVIEW_DRAWING_ENDINGS,
    PREVIEW_MARKDOWN_ENDINGS,
    PREVIEW_MEDIA,
    PREVIEW_OTHER_ENCODING,
    PREVIEW_TABLE_COLUMNS,
    PREVIEW_TABLE_DELIMITERS,
    PREVIEW_TABLE_ROWS,
    PREVIEW_TEXT_BYTES,
)

type PreviewKind = Literal["text", "markdown", "table", "drawing", "picture", "pdf", "sound", "video", "other"]


# What the explorer shows of one file beside its list. `text` is the start of the file, `shown_bytes` long, for the kinds that are read as text;
# a table also comes laid out as `columns` and `rows`. A picture, a PDF, a sound and a video are fetched by the page as they are (`media_file`).
class FilePreview(TypedDict):
    path: str
    name: str
    kind: PreviewKind
    size: int
    modified: float
    text: str
    shown_bytes: int
    columns: list[str]
    rows: list[list[str]]
    more_rows: bool
    more_columns: bool


# The file at `path` when it may be shown: it is there, and it is not kept in the protected place, as for the file window (`text_files.py`).
def previewable_file(path: Path) -> Path | PickerProblem:
    if not permitted_resource_path(path=path, home_directory=Path.home()):
        return PickerProblem(status=403, message="This file is kept in a protected place, so it is not shown here.")
    if not path.is_file():
        return PickerProblem(status=404, message=f"""There is no file at {path}. It may be a folder, or it was removed.""")
    return path


def preview_file(path: Path) -> FilePreview | PickerProblem:
    target = previewable_file(path)
    if isinstance(target, PickerProblem):
        return target
    found = target.stat()
    ending = target.suffix.lower()
    preview: FilePreview = {
        "path": str(target), "name": target.name, "kind": "other", "size": found.st_size, "modified": found.st_mtime,
        "text": "", "shown_bytes": 0, "columns": [], "rows": [], "more_rows": False, "more_columns": False,
    }
    if ending in PREVIEW_MEDIA:
        preview["kind"] = PREVIEW_MEDIA[ending][0]
        return preview
    try:
        with target.open("rb") as opened:
            start = opened.read(PREVIEW_TEXT_BYTES)
    except PermissionError:
        return PickerProblem(status=403, message="This file cannot be read by your user, so it is not shown here.")
    whole = len(start) == found.st_size
    if b"\x00" in start:
        return preview
    try:
        # A cut in the middle of a letter is left out, not taken for a file that is not text.
        text = codecs.getincrementaldecoder("utf-8")().decode(start, final=whole)
    except UnicodeDecodeError:
        # Text that is not UTF-8 is most often what Windows writes for Western languages, so it is read as that.
        text = start.decode(encoding=PREVIEW_OTHER_ENCODING, errors="replace")
    preview.update(kind="text", text=text, shown_bytes=len(start))
    if ending in PREVIEW_MARKDOWN_ENDINGS:
        preview["kind"] = "markdown"
    elif ending in PREVIEW_DRAWING_ENDINGS and whole:
        preview["kind"] = "drawing"
    elif ending in PREVIEW_TABLE_DELIMITERS:
        try:
            lines = list(csv.reader(io.StringIO(text, newline=""), delimiter=PREVIEW_TABLE_DELIMITERS[ending]))
        except csv.Error:
            return preview
        # The last line of a file that was cut may be half a line.
        complete = lines if whole else lines[:-1]
        if complete:
            preview.update(
                kind="table", columns=complete[0][:PREVIEW_TABLE_COLUMNS], rows=[line[:PREVIEW_TABLE_COLUMNS] for line in complete[1 : PREVIEW_TABLE_ROWS + 1]],
                more_rows=not whole or len(complete) > PREVIEW_TABLE_ROWS + 1, more_columns=any(len(line) > PREVIEW_TABLE_COLUMNS for line in complete[: PREVIEW_TABLE_ROWS + 1]),
            )
    return preview


# The file itself, for the page to show: only the kinds a browser shows without running anything of theirs inside the page. Comes back with the
# file and the kind it is sent as.
def media_file(path: Path) -> tuple[Path, str] | PickerProblem:
    target = previewable_file(path)
    if isinstance(target, PickerProblem):
        return target
    ending = target.suffix.lower()
    if ending not in PREVIEW_MEDIA:
        return PickerProblem(status=415, message="Only pictures, PDF files, sound and video are handed over as they are.")
    return target, PREVIEW_MEDIA[ending][1]
