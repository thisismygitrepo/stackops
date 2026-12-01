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
# of `keys`. `tool` is what the app calls the tool and `loss` what stops once no such secret is left.
# The names are the ones the tools' own code looks for: `stackops/secrets/readers.py` (quick password, VirusTotal) and `helpers_devops/vault.py`.
@dataclass(frozen=True)
class VaultReader:
    login: str
    keys: tuple[str, ...]
    tool: str
    loss: str


VAULT_READERS: Final[tuple[VaultReader, ...]] = (
    VaultReader(login="quickPassword", keys=("PASSWORD",), tool="Sharing", loss="Share a folder and Share this terminal take their quick password from it, and will have none."),
    VaultReader(login="virusTotal", keys=("API_KEY",), tool="Security scans", loss="Security scans take their VirusTotal key from it, and will have none."),
    VaultReader(
        login=DEFAULT_BITWARDEN_LOGIN_NAME, keys=BITWARDEN_SECRET_KEYS, tool="Unlock Bitwarden", loss="Unlock Bitwarden signs in with it, and will have nothing to sign in with."
    ),
)
