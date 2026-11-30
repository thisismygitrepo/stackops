import re
from typing import Final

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
