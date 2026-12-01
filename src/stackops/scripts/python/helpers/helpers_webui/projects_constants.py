from typing import Final

# How many other folders the Versions page offers as workspaces beside the one it shows.
WORKSPACE_CANDIDATE_LIMIT: Final[int] = 12

# Looking for a repository's encrypted copy goes over the network, so it gives up quickly: the page only wants to say whether it is there.
COPY_LOOK_FLAGS: Final[tuple[str, ...]] = ("--contimeout", "8s", "--timeout", "20s", "--retries", "1", "--low-level-retries", "2")
COPY_LOOK_TIMEOUT_SECONDS: Final[float] = 40.0
# rclone's exit codes for a folder and a file that are not there.
COPY_MISSING_EXIT_CODES: Final[frozenset[int]] = frozenset({3, 4})

# A run started with a typed password is watched from the page, which reads what it printed so far every moment or so.
JOB_MODULE: Final[str] = "stackops.scripts.python.helpers.helpers_webui.projects_job_child"
JOB_OUTPUT_LINES_KEPT: Final[int] = 800
JOB_COLUMNS: Final[str] = "110"
FINISHED_JOBS_KEPT: Final[int] = 6
# How long a finished run's last lines are waited for. A program it started may still hold its output open, and the page must not wait on that.
JOB_READ_GRACE_SECONDS: Final[float] = 2.0
JOB_SECRET_MASK: Final[str] = "******"
