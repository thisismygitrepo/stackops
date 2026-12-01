from dataclasses import dataclass
from typing import Final, Literal

from stackops.scripts.python.helpers.helpers_devops.vault import BITWARDEN_SECRET_KEYS, DEFAULT_BITWARDEN_LOGIN_NAME

type VaultRemovalStatus = Literal["planned", "removed"]
# How a request to arrive with things ticked was met: nothing was asked for, what was asked for is ticked, several things fit where one was
# meant, or nothing fits.
type VaultAskedFor = Literal["", "ticked", "several", "nothing"]

NOTHING_TICKED: Final[str] = "Tick what should go first."
NOT_THERE: Final[str] = "Something ticked is no longer in the vault file. The vault is being read again, so tick what should go once more."
STOPPED: Final[str] = "The vault file changed on disk while things were being removed, so the rest was left as it is."


# A tool of StackOps' own that takes what it needs from the person's vault file by name: a login called `login` with a secret holding every one
# of `keys`. `tool` is what the app calls the tool, `left` what becomes of it once no such secret is there, and `why` what it needs one for.
# The names are the ones the tools' own code looks for: `stackops/secrets/readers.py` (quick password, VirusTotal) and `helpers_devops/vault.py`.
@dataclass(frozen=True)
class VaultReader:
    login: str
    keys: tuple[str, ...]
    tool: str
    left: str
    why: str


VAULT_READERS: Final[tuple[VaultReader, ...]] = (
    VaultReader(
        login="quickPassword", keys=("PASSWORD",), tool="Sharing", left="Sharing is left without its quick password.",
        why="Share a folder and Share this terminal protect what they share with it.",
    ),
    VaultReader(
        login="virusTotal", keys=("API_KEY",), tool="Security scans", left="Security scans are left without a VirusTotal key.",
        why="They send files to VirusTotal with it, so no scan can run until a key is added again.",
    ),
    VaultReader(
        login=DEFAULT_BITWARDEN_LOGIN_NAME, keys=BITWARDEN_SECRET_KEYS, tool="Unlock Bitwarden", left="Unlock Bitwarden is left without its sign-in.",
        why="It signs in with the three values of this secret, and needs every one of them.",
    ),
)
