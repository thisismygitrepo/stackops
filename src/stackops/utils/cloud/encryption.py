from pathlib import Path
from typing import Literal, TypeAlias

EncryptionMode: TypeAlias = Literal["symmetric", "asymmetric"]
EncryptionModeChoice: TypeAlias = Literal["symmetric", "s", "asymmetric", "a"]
EncryptionModeOrNoneChoice: TypeAlias = Literal["symmetric", "s", "asymmetric", "a", "none", "n"]
ENCRYPTION_MODES: tuple[EncryptionMode, ...] = ("symmetric", "asymmetric")
ENCRYPTION_MODES_DISPLAY = "symmetric, s, asymmetric, a"
# A key in the local keyring, public key files that need no import or trust, or None for your own key.
GpgRecipient: TypeAlias = str | tuple[Path, ...] | None


def parse_encryption_mode(value: object, *, label: str = "encryption") -> EncryptionMode:
    if not isinstance(value, str):
        raise ValueError(f"{label} must be one of: {ENCRYPTION_MODES_DISPLAY}.")
    token = value.strip().lower()
    match token:
        case "symmetric" | "s":
            return "symmetric"
        case "asymmetric" | "a":
            return "asymmetric"
        case _:
            raise ValueError(f"{label} must be one of: {ENCRYPTION_MODES_DISPLAY}.")
