from typing import Final, Literal

# What stands at the place a copy is to be written to: nothing, a vault file, a file of some other kind, a folder, or the file being copied from.
type VaultSubsetTargetState = Literal["free", "vault", "other", "folder", "same"]
# Why nothing can be written there: this user may not write in the folder, may not change the file, or something on the way is not a folder.
type VaultSubsetBlock = Literal["", "folder", "file", "not-folder"]
type VaultSubsetConflict = Literal["throw-error", "overwrite", "append"]

# The name a copy gets when only a folder is given for it.
SUBSET_COPY_NAME: Final[str] = "vault-copy.json"
# How many numbered names are tried to find one that is free beside a file that is already there.
SUBSET_FREE_NAME_TRIES: Final[int] = 99
# Why a copy was refused at a place nothing can be written to. `{blocker}` is what stands in the way.
SUBSET_BLOCK_WORDS: Final[dict[VaultSubsetBlock, str]] = {
    "folder": "You are not allowed to write in {blocker}. Choose another place.",
    "file": "You are not allowed to change {blocker}. Choose another place.",
    "not-folder": "{blocker} is a file, not a folder, so nothing can be put inside it. Choose another place.",
}
