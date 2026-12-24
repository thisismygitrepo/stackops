import json
import os
import tempfile
from pathlib import Path
from stat import S_IMODE

from stackops.secrets.loader import load_secrets_file
from stackops.secrets.lock import LockedSecretsFile
from stackops.secrets.models import SecretsFile

PRIVATE_SECRETS_FILE_MODE = 0o600
PRIVATE_SECRETS_DIRECTORY_MODE = 0o700


def _write_temporary_file(secrets_path: Path, text: str, mode: int) -> Path:
    descriptor, temporary_name = tempfile.mkstemp(prefix=f".{secrets_path.name}.", dir=secrets_path.parent)
    temporary_path = Path(temporary_name)
    try:
        os.chmod(temporary_path, mode)
        stream = os.fdopen(descriptor, "w", encoding="utf-8")
        descriptor = -1
        with stream:
            stream.write(text)
            stream.flush()
            os.fsync(stream.fileno())
    except BaseException:
        if descriptor >= 0:
            os.close(descriptor)
        temporary_path.unlink(missing_ok=True)
        raise
    return temporary_path


def _write_temporary_secrets_file(secrets_path: Path, secrets_file: SecretsFile, mode: int) -> Path:
    temporary_path = _write_temporary_file(secrets_path=secrets_path, text=json.dumps(secrets_file, indent=2, ensure_ascii=False) + "\n", mode=mode)
    try:
        load_secrets_file(temporary_path)
    except BaseException:
        temporary_path.unlink(missing_ok=True)
        raise
    return temporary_path


def create_secrets_file(secrets_path: Path, secrets_file: SecretsFile) -> None:
    secrets_path.parent.mkdir(mode=PRIVATE_SECRETS_DIRECTORY_MODE, parents=True, exist_ok=True)
    temporary_path = _write_temporary_secrets_file(
        secrets_path=secrets_path,
        secrets_file=secrets_file,
        mode=PRIVATE_SECRETS_FILE_MODE,
    )
    try:
        os.link(temporary_path, secrets_path)
    finally:
        temporary_path.unlink(missing_ok=True)


# A secrets file reached through a link is replaced where it really is, so the link stays a link.
def replace_secrets_file(locked: LockedSecretsFile, secrets_file: SecretsFile) -> None:
    target_path = locked.path.resolve()
    temporary_path = _write_temporary_secrets_file(
        secrets_path=target_path,
        secrets_file=secrets_file,
        mode=S_IMODE(target_path.stat().st_mode),
    )
    try:
        os.replace(temporary_path, target_path)
    finally:
        temporary_path.unlink(missing_ok=True)


# For changing the text around the logins, such as the line that names the schema. The text is written as given, even when the file breaks the
# schema elsewhere, so that such a file can still be repaired.
def replace_secrets_text(locked: LockedSecretsFile, text: str) -> None:
    target_path = locked.path.resolve()
    temporary_path = _write_temporary_file(secrets_path=target_path, text=text, mode=S_IMODE(target_path.stat().st_mode))
    try:
        os.replace(temporary_path, target_path)
    finally:
        temporary_path.unlink(missing_ok=True)
