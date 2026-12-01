from typing import Final

# Reading from cloud storage is given a short wait, so a cloud that does not answer shows as that and not as a view that hangs.
RCLONE_READ_FLAGS: Final[tuple[str, ...]] = ("--contimeout", "6s", "--timeout", "15s", "--retries", "1", "--low-level-retries", "2")
LIST_TIMEOUT_SECONDS: Final[float] = 30.0
SIZE_TIMEOUT_SECONDS: Final[float] = 25.0
REMOTES_TIMEOUT_SECONDS: Final[float] = 10.0
# A folder with more entries than this is shown cut short, with a word that it is.
LIST_ENTRY_LIMIT: Final[int] = 2000
# The kinds of rclone remote that only wrap another one, whose service is the one worth naming.
WRAPPER_KINDS: Final[frozenset[str]] = frozenset({"alias", "crypt", "chunker", "hasher"})
REMOTE_NAME_PATTERN: Final[str] = r"[\w.+@][\w.+@ -]*"

# The value name `--password-name` reads from a login of the vault.
VAULT_PASSWORD_KEY: Final[str] = "PASSWORD"

# How long a typed password waits to be read by the run it was typed for, and how often it is checked whether the run has come for it.
PASSWORD_WAIT_SECONDS: Final[float] = 90.0
PASSWORD_POLL_SECONDS: Final[float] = 0.05
PASSWORD_FOLDER_PREFIX: Final[str] = "stackops-cloud-copy-"
PASSWORD_PIPE_NAME: Final[str] = "password"
