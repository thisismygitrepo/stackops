import subprocess
from dataclasses import dataclass
from itertools import pairwise

from stackops.utils.io import build_gpg_environment

KYBER_ALGORITHM = "8"
UNUSABLE_VALIDITIES = frozenset({"i", "d", "r", "e", "n"})


@dataclass(frozen=True, slots=True)
class ReceivingKey:
    user_id: str
    recipient: str
    post_quantum: bool


def find_receiving_key() -> ReceivingKey | None:
    # A gpg older than 2.5 lists every key and still exits 2 when one of them has a Kyber subkey, so the exit code is not checked.
    listing = subprocess.run(
        ["gpg", "--batch", "--with-colons", "--list-secret-keys"], capture_output=True, encoding="utf-8", env=build_gpg_environment(), check=False
    ).stdout
    records = [line.split(":") for line in listing.splitlines()]
    key_starts = [index for index, record in enumerate(records) if record[0] == "sec"]
    for start, end in pairwise([*key_starts, len(records)]):
        key_records = records[start:end]
        if key_records[0][1] in UNUSABLE_VALIDITIES or "D" in key_records[0][11]:
            continue
        # A sender's gpg encrypts to the newest subkey it can use, which need not be one this gpg can open, and an older gpg
        # skips a Kyber subkey without saying so. So the command names one subkey with "!", which allows no other.
        decrypting_keys = [
            (record[3] == KYBER_ALGORITHM, int(record[5]), key_records[position + 1][9])
            for position, record in enumerate(key_records)
            if record[0] in ("sec", "ssb") and record[1] not in UNUSABLE_VALIDITIES and "e" in record[11]
        ]
        if len(decrypting_keys) == 0:
            continue
        post_quantum, _created, fingerprint = max(decrypting_keys)
        return ReceivingKey(user_id=next((record[9] for record in key_records if record[0] == "uid"), ""), recipient=f"{fingerprint}!", post_quantum=post_quantum)
    return None
