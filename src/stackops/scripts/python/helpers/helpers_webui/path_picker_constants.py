import re
from typing import Final, Literal

SUGGESTION_LIMIT: Final[int] = 60
LISTING_LIMIT: Final[int] = 4000
MEASURE_LIMIT: Final[int] = 20_000

# Where a file dropped onto the page is kept when its original cannot be found on this machine, under the home folder.
DROPPED_FOLDER_PARTS: Final[tuple[str, ...]] = ("tmp_results", "stackops", "webui", "dropped")
DROPPED_BATCH_STAMP: Final[str] = "%Y%m%d-%H%M%S"
DROPPED_BATCH_PATTERN: Final[re.Pattern[str]] = re.compile(r"\d{8}-\d{6}-[0-9a-f]{4}")
# Room that must stay free on the disk after a dropped file is saved.
DROPPED_SPARE_BYTES: Final[int] = 512 * 1024 * 1024

# A dropped file and a file on disk are the same one when name and size agree and their change times lie this close: a browser rounds the time to
# a millisecond, and some file systems keep it only to the second.
LOCATE_TIME_SLACK_SECONDS: Final[float] = 1.0
LOCATE_SEARCH_SECONDS: Final[float] = 3.0
LOCATE_CANDIDATE_LIMIT: Final[int] = 200
LOCATE_ITEM_LIMIT: Final[int] = 20
# How far the working folder is walked for a dropped item the file index does not know: this many folders deep, and no more folders than this.
LOCATE_WALK_DEPTH: Final[int] = 5
LOCATE_WALK_FOLDERS: Final[int] = 4000
LOCATE_WALK_SKIPPED: Final[frozenset[str]] = frozenset({"node_modules", "__pycache__", "site-packages", "target", "dist", "build"})
LOCATE_CHILD_LIMIT: Final[int] = 400

HOME_PLACES: Final[tuple[tuple[str, str, str], ...]] = (("desktop", "Desktop", "Desktop"), ("documents", "Documents", "Documents"), ("downloads", "Downloads", "Downloads"))
VOLUME_ROOTS: Final[tuple[str, ...]] = ("/Volumes/", "/mnt/", "/media/", "/run/media/")

# The folders visited most, as zoxide keeps them, for a machine that has it. Its list is read at most this often, since the box asks on every
# letter typed, and the read is given up after `FREQUENT_READ_SECONDS`.
FREQUENT_PROGRAM: Final[str] = "zoxide"
FREQUENT_KEPT_SECONDS: Final[float] = 20.0
FREQUENT_READ_SECONDS: Final[float] = 2.0
# How many of them the list under the box offers, and how many the places hold.
FREQUENT_SUGGESTED: Final[int] = 8
FREQUENT_PLACES: Final[int] = 12

# The preview beside the explorer's list (`path_picker_preview.py`): how much of the start of a text file is read for it, and how much of a
# table is laid out.
PREVIEW_TEXT_BYTES: Final[int] = 256 * 1024
PREVIEW_OTHER_ENCODING: Final[str] = "cp1252"
PREVIEW_TABLE_ROWS: Final[int] = 200
PREVIEW_TABLE_COLUMNS: Final[int] = 30
PREVIEW_MARKDOWN_ENDINGS: Final[frozenset[str]] = frozenset({".md", ".markdown", ".mdx"})
PREVIEW_TABLE_DELIMITERS: Final[dict[str, str]] = {".csv": ",", ".tsv": "\t"}
# A drawing is text the page shows as a picture. It is never handed over as a file, where it could carry a script.
PREVIEW_DRAWING_ENDINGS: Final[frozenset[str]] = frozenset({".svg"})
# The only files the page is handed as they are, by their ending: what the preview calls each kind, and the kind it is sent as.
PREVIEW_MEDIA: Final[dict[str, tuple[Literal["picture", "pdf", "sound", "video"], str]]] = {
    ".png": ("picture", "image/png"), ".jpg": ("picture", "image/jpeg"), ".jpeg": ("picture", "image/jpeg"), ".gif": ("picture", "image/gif"),
    ".webp": ("picture", "image/webp"), ".avif": ("picture", "image/avif"), ".bmp": ("picture", "image/bmp"), ".ico": ("picture", "image/x-icon"),
    ".pdf": ("pdf", "application/pdf"),
    ".mp3": ("sound", "audio/mpeg"), ".wav": ("sound", "audio/wav"), ".m4a": ("sound", "audio/mp4"), ".ogg": ("sound", "audio/ogg"), ".flac": ("sound", "audio/flac"),
    ".mp4": ("video", "video/mp4"), ".m4v": ("video", "video/mp4"), ".webm": ("video", "video/webm"), ".mov": ("video", "video/quicktime"),
}
