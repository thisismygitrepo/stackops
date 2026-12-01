from typing import Final, Literal

# What stands at a place a vault file could be created at: nothing (so one can be), a vault file, a file that does not read as one, a folder,
# or something that keeps a file from being written there, said in the place's `trouble`.
type VaultInitPlaceState = Literal["free", "vault", "unreadable", "folder", "blocked"]
type VaultInitSchemaState = Literal["current", "stale", "missing"]
# How Git stands to a path: no repository holds it, a rule keeps it out, nothing keeps it out, or a file there is already in the history.
type VaultInitGitState = Literal["outside", "ignored", "open", "tracked"]
type VaultInitProjectKind = Literal["repository", "workspace", "none"]

# A place is named the way the Vault page names the file there. One of the person's own choosing is named by a path instead.
VAULT_INIT_USER: Final[str] = "user"
VAULT_INIT_CUSTOM: Final[str] = "custom"
VAULT_INIT_MEMBER_PREFIX: Final[str] = "workspace:"
VAULT_INIT_IGNORE_FILE: Final[str] = ".gitignore"
VAULT_INIT_GIT_TIMEOUT_SECONDS: Final[float] = 5.0
VAULT_INIT_READERS: Final[int] = 8
