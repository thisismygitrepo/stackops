from typing import Final

# How many other folders the Versions page offers as workspaces beside the one it shows.
WORKSPACE_CANDIDATE_LIMIT: Final[int] = 12

# Looking for a repository's encrypted copy goes over the network, so it gives up quickly: the page only wants to say whether it is there.
COPY_LOOK_FLAGS: Final[tuple[str, ...]] = ("--contimeout", "8s", "--timeout", "20s", "--retries", "1", "--low-level-retries", "2")
COPY_LOOK_TIMEOUT_SECONDS: Final[float] = 40.0
# rclone's exit codes for a folder and a file that are not there.
COPY_MISSING_EXIT_CODES: Final[frozenset[int]] = frozenset({3, 4})

# How many projects of the list are read at once. Each reading is a few Git commands, so a long list is not read one by one.
LIST_READERS: Final[int] = 8
# How many folders the preview of adding a folder looks into before it stops and says there may be more.
REGISTER_SCAN_FOLDER_LIMIT: Final[int] = 4000
