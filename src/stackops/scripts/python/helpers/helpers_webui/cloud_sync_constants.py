from typing import Final

# Looking into a cloud folder goes over the network, so it gives up quickly: the view only wants to show what is there.
LISTING_FLAGS: Final[tuple[str, ...]] = ("--contimeout", "8s", "--timeout", "20s", "--retries", "1", "--low-level-retries", "2")
LISTING_TIMEOUT_SECONDS: Final[float] = 45.0
LISTING_ROWS_LIMIT: Final[int] = 600

# A trial run lists both sides whole, so it takes as long as the folders are big. One attempt: a second would only say the same again.
TRIAL_FLAGS: Final[tuple[str, ...]] = ("--dry-run", "--use-json-log", "--retries", "1")
TRIAL_TIMEOUT_SECONDS: Final[float] = 900.0
# How many of a plan's changes are sent to the page. The counts and sizes are always of all of them.
PLAN_ROWS_LIMIT: Final[int] = 400
# For how many files that differ both dates are read, to say which copy is the newer one.
FACTS_LIMIT: Final[int] = 400
# Clouds keep a file's date to the second at best, so a copy only counts as newer past this.
NEWER_SLACK_SECONDS: Final[float] = 2.0

# What rclone says when the pair has no two-way record yet, or lost it to a run that broke off.
NO_RECORD_MARKER: Final[str] = "cannot find prior Path1 or Path2 listings"
MISSING_FOLDER_MARKER: Final[str] = "directory not found"
