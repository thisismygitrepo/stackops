import base64
import binascii
import shutil
import signal
import subprocess
from collections.abc import Generator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from tempfile import mkdtemp
from types import FrameType
from typing import Final, NoReturn

import typer

ONE_TIME_KEY_LIFETIME: Final[str] = "1d"
CLOSING_SIGNALS: Final[tuple[str, ...]] = ("SIGTERM", "SIGHUP")


@dataclass(frozen=True, slots=True)
class OneTimeKey:
    gpg_home: Path
    public_key: str


def encode_public_key(public_key: bytes) -> str:
    # A QR code stores capital letters and digits in less room than mixed case, so base32 makes a smaller one than base64.
    return base64.b32encode(public_key).decode("ascii").rstrip("=")


def decode_public_key(text: str) -> bytes:
    try:
        return base64.b32decode(text + "=" * (-len(text) % 8))
    except binascii.Error as failure:
        raise typer.BadParameter("This is not a public key as `devops network receive --propose` shows it.", param_hint="--public-key") from failure


def _run_gpg(gpg_home: Path, arguments: list[str]) -> bytes:
    completed = subprocess.run(["gpg", "--homedir", str(gpg_home), "--batch", "--quiet", *arguments], capture_output=True, check=False)
    if completed.returncode != 0:
        typer.echo(f"❌ Error: Could not make a one-time GPG key: {completed.stderr.decode(encoding='utf-8', errors='replace').strip()}", err=True)
        raise typer.Exit(code=1)
    return completed.stdout


def _exit_on_signal(signal_number: int, _frame: FrameType | None) -> NoReturn:
    raise SystemExit(128 + signal_number)


@contextmanager
def one_time_key() -> Generator[OneTimeKey]:
    # Closing the terminal window must delete the private key too.
    for name in CLOSING_SIGNALS:
        if hasattr(signal, name):
            signal.signal(getattr(signal, name), _exit_on_signal)
    gpg_home = Path(mkdtemp(prefix="stackops-key-"))
    try:
        no_passphrase = ["--passphrase", ""]
        _run_gpg(gpg_home, [*no_passphrase, "--quick-generate-key", "StackOps", "ed25519", "cert", ONE_TIME_KEY_LIFETIME])
        records = [line.split(":") for line in _run_gpg(gpg_home, ["--with-colons", "--list-secret-keys"]).decode("utf-8").splitlines()]
        fingerprint = next(record[9] for record in records if record[0] == "fpr")
        _run_gpg(gpg_home, [*no_passphrase, "--quick-add-key", fingerprint, "cv25519", "encr", ONE_TIME_KEY_LIFETIME])
        yield OneTimeKey(gpg_home=gpg_home, public_key=encode_public_key(_run_gpg(gpg_home, ["--export", "--export-options", "export-minimal"])))
    finally:
        subprocess.run(["gpgconf", "--homedir", str(gpg_home), "--kill", "all"], capture_output=True, check=False)
        shutil.rmtree(gpg_home)
