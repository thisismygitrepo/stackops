from typing import Final, Literal

# How Git stands to a project's vault file: left out of the project's history, already part of it, not left out (so a commit of everything takes
# it along), or none of these: a file of the person's own, a folder Git does not track, or a machine without Git.
type VaultAddGit = Literal["ignored", "tracked", "included", "none"]
# What a save does when it comes to a login's name: a login of its own, one more secret for the login already there, or that login replaced.
type VaultAddHow = Literal["new", "join", "replace"]

VAULT_ADD_GIT_SECONDS: Final[float] = 5.0
VAULT_ADD_MOVED_ON: Final[str] = "The vault file changed after this was opened, so nothing was saved. It has been read again: check what it says now, then save."
VAULT_ADD_NAME_RULE: Final[str] = "A value's name is made of letters, digits and underscores, and does not start with a digit."
