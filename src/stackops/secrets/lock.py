import sys
from collections.abc import Generator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

from stackops.secrets.paths import SECRETS_WRITE_LOCK_PATH


# Changing a secrets file means reading it, changing what was read and writing all of it back, so two programs doing that at once would lose one
# of the changes. The functions in writer.py take this object instead of a path, so a change made without the lock does not type check.
@dataclass(frozen=True, slots=True)
class LockedSecretsFile:
    path: Path


# Hold it from the read to the write, and never while waiting for a person: every other change to any secrets file on this machine waits for it.
# It does not nest, so a function that needs it held takes the `LockedSecretsFile` of its caller. The lock is a file of its own because the
# secrets file is replaced on every write, and is kept outside the secrets folder because that is usually a git repository.
@contextmanager
def lock_secrets_file(secrets_path: Path) -> Generator[LockedSecretsFile]:
    SECRETS_WRITE_LOCK_PATH.parent.mkdir(parents=True, exist_ok=True)
    with SECRETS_WRITE_LOCK_PATH.open("a+b") as lock_file:
        if sys.platform == "win32":
            import msvcrt  # pylint: disable=import-error  # Windows-only stdlib module, unresolvable on other platforms

            lock_file.seek(0)
            msvcrt.locking(lock_file.fileno(), msvcrt.LK_LOCK, 1)
            try:
                yield LockedSecretsFile(path=secrets_path)
            finally:
                lock_file.seek(0)
                msvcrt.locking(lock_file.fileno(), msvcrt.LK_UNLCK, 1)
            return

        import fcntl

        fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX)
        try:
            yield LockedSecretsFile(path=secrets_path)
        finally:
            fcntl.flock(lock_file.fileno(), fcntl.LOCK_UN)
