from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.vault_delete_constants import VaultAskedFor, VaultRemovalStatus
from stackops.scripts.python.helpers.helpers_webui.vault_file_constants import VaultRotationState
from stackops.secrets.models import SecretsFile


# Where a secret stands against its own replacement interval, the way the Vault file page counts it: `age` is the days since it was last
# replaced and -1 without a date that can be read, `every` the days between replacements and 0 when none is set.
class VaultTreeRotation(TypedDict):
    state: VaultRotationState
    last: str
    every: int
    age: int
    owner: str


# A secret as the tree lists it: its labels and the names of its values, never a value. `used_by` names the tool of StackOps' own that takes
# what it needs from this secret, and is empty for every other secret.
class VaultTreeSecret(TypedDict):
    index: int
    name: str
    description: str
    tags: list[str]
    scopes: list[str]
    rotation: VaultTreeRotation | None
    values: list[str]
    used_by: str


class VaultTreeLogin(TypedDict):
    index: int
    name: str
    account: str
    description: str
    tags: list[str]
    secrets: list[VaultTreeSecret]


# `version` is the hash of the file as it was read and empty for a file that is not there. `problem` says why a file could not be read.
class VaultTreeFile(TypedDict):
    name: str
    path: str
    exists: bool
    version: str
    problem: str
    logins: list[VaultTreeLogin]


# One secret by its file and place there, with the names of the values meant in it.
class VaultSecretPlace(TypedDict):
    source: str
    login: int
    secret: int
    keys: list[str]


# `matches` are the secrets that fit what the view was opened with, and `asked` says what to make of them.
class VaultDeleteTree(TypedDict):
    files: list[VaultTreeFile]
    asked: VaultAskedFor
    matches: list[VaultSecretPlace]


class VaultCounts(TypedDict):
    logins: int
    secrets: int
    values: int


# `keys` are the names of the values that go. `whole` says they are all the secret holds, so the secret itself goes.
class VaultRemovedSecret(TypedDict):
    index: int
    name: str
    whole: bool
    keys: list[str]


# `whole` says the login is left without a secret, so it goes too.
class VaultRemovedLogin(TypedDict):
    index: int
    name: str
    account: str
    whole: bool
    secrets: list[VaultRemovedSecret]


# What goes from one file and what that leaves in it. `file_removed` says no login is left, so the file itself goes.
class VaultFileReceipt(TypedDict):
    source: str
    path: str
    logins: list[VaultRemovedLogin]
    file_removed: bool
    goes: VaultCounts
    left: VaultCounts


# A tool of StackOps' own that finds what it reads in the vault now and would not afterwards: what becomes of it, and what it needed it for.
class VaultCutOff(TypedDict):
    tool: str
    login: str
    left: str
    why: str


# A value name that goes while another secret still holds a value of that name.
class VaultKeptName(TypedDict):
    name: str
    source: str
    login: str
    secret: str


# The same account of a removal before it is made (`planned`) and after (`removed`). `names_gone` are the value names no vault file holds any
# more. `stopped` says why a removal ended part-way, with `files` then holding only what did go.
class VaultRemovalReceipt(TypedDict):
    status: VaultRemovalStatus
    files: list[VaultFileReceipt]
    cut_off: list[VaultCutOff]
    names_gone: list[str]
    names_kept: list[VaultKeptName]
    stopped: str


@dataclass(frozen=True)
class SecretPick:
    login: int
    secret: int
    keys: tuple[str, ...]
    whole: bool


# What is ticked in one vault file, in the file's own order, with the file as it read in the version the page was shown.
@dataclass(frozen=True)
class FilePicks:
    source: str
    path: Path
    secrets_file: SecretsFile
    picks: tuple[SecretPick, ...]
