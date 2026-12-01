from typing import Final

# How many other folders the Versions page offers as workspaces beside the one it shows.
WORKSPACE_CANDIDATE_LIMIT: Final[int] = 12

# Looking for a repository's encrypted copy goes over the network, so it gives up quickly: the page only wants to say whether it is there.
COPY_LOOK_FLAGS: Final[tuple[str, ...]] = ("--contimeout", "8s", "--timeout", "20s", "--retries", "1", "--low-level-retries", "2")
COPY_LOOK_TIMEOUT_SECONDS: Final[float] = 40.0
# rclone's exit codes for a folder and a file that are not there.
COPY_MISSING_EXIT_CODES: Final[frozenset[int]] = frozenset({3, 4})
