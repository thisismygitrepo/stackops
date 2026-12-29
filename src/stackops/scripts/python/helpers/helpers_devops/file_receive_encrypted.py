import os
import shutil
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from tempfile import NamedTemporaryFile, mkdtemp

import typer

from stackops.scripts.python.helpers.helpers_devops.file_transfer_programs import require_programs
from stackops.utils.cloud.encryption import EncryptionMode


@dataclass(frozen=True, slots=True)
class CrocAttempt:
    returncode: int
    transfer_started: bool
    output: str


def make_receiving_folder() -> Path:
    from stackops.utils.path_core import tmp

    return Path(mkdtemp(prefix=".stackops-receive-", dir=tmp(folder="stackops/data", file=None, root="~/tmp_results")))


def attempt_croc_receive(*, code: str, relay: str | None, staging_root: Path) -> CrocAttempt:
    relay_arguments = [] if relay is None else ["--relay", relay]
    arguments = ["croc", *relay_arguments, "--yes", "--out", str(staging_root)]
    environment = dict(os.environ)
    if os.name == "nt":
        arguments.append(code)
    else:
        environment["CROC_SECRET"] = code
    with NamedTemporaryFile(mode="wb", delete_on_close=False) as log, Path(log.name).open(mode="rb") as log_reader:
        process = subprocess.Popen(arguments, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, env=environment)  # pylint: disable=consider-using-with  # reaped in the finally block below
        try:
            transfer_started = False
            while True:
                returncode = process.poll()
                transfer_started = transfer_started or any(staging_root.iterdir())
                if transfer_started:
                    sys.stderr.buffer.write(log_reader.read())
                    sys.stderr.buffer.flush()
                if returncode is not None:
                    break
                time.sleep(0.2)
        finally:
            if process.poll() is None:
                process.terminate()
                process.wait()
        output = Path(log.name).read_text(encoding="utf-8", errors="replace").replace("\r", "\n").strip()
    return CrocAttempt(returncode=returncode, transfer_started=transfer_started, output=output)


def stop_unless_retryable(*, attempt: CrocAttempt, staging_root: Path) -> None:
    if attempt.transfer_started:
        typer.echo(f"❌ Error: The transfer broke off before the file was complete (croc exit code {attempt.returncode}).", err=True)
    elif attempt.returncode == 0:
        typer.echo(attempt.output, err=True)
        typer.echo("❌ Error: croc finished but delivered no file. Only files and folders can be received this way.", err=True)
    else:
        return
    shutil.rmtree(staging_root)
    raise typer.Exit(code=1)


def decrypt_received(*, staging_root: Path, mode: EncryptionMode, password: str | None, one_time_gpg_home: Path | None) -> list[Path]:
    from stackops.scripts.python.helpers.helpers_devops.cli_data_encrypt import (
        _decrypt_to_output,  # pyright: ignore[reportPrivateUsage]
        _match_archive_suffix,  # pyright: ignore[reportPrivateUsage]
        _stripped_artifact_name,  # pyright: ignore[reportPrivateUsage]
    )

    decrypted_paths: list[Path] = []
    for received in sorted(staging_root.iterdir()):
        if not received.is_file() or received.suffix != ".gpg":
            typer.echo(f"❌ Error: The sender did not use --encryption {mode}, so there is nothing to decrypt. Received as sent: {received}", err=True)
            raise typer.Exit(code=1)
        inner_name = received.name.removesuffix(".gpg")
        archive_suffix = _match_archive_suffix(inner_name)
        output_path = Path.cwd() / _stripped_artifact_name(inner_name, archive_suffix=archive_suffix)
        try:
            _decrypt_to_output(source=received, mode=mode, pwd=password, gpg_home=one_time_gpg_home, archive_suffix=archive_suffix, output_path=output_path, overwrite=False)
        except (OSError, ValueError, RuntimeError) as failure:
            typer.echo(f"❌ Error: {failure}", err=True)
            if one_time_gpg_home is not None:
                shutil.rmtree(staging_root)
                typer.echo("The one-time key is gone, so what arrived cannot be opened any more. Fix this and have the file sent again.", err=True)
                raise typer.Exit(code=1) from failure
            how_to_open = "--encryption asymmetric" if password is None else f"--password {password}"
            typer.echo(f"The encrypted file is kept at {received}. Decrypt it elsewhere with: devops data decrypt {received} {how_to_open} --output <new path>", err=True)
            raise typer.Exit(code=1) from failure
        decrypted_paths.append(output_path)
    shutil.rmtree(staging_root)
    return decrypted_paths


def receive_encrypted(*, code: str, relay: str | None, mode: EncryptionMode, password: str | None) -> None:
    require_programs(("croc", "gpg"))
    staging_root = make_receiving_folder()
    typer.echo("⏳ Reaching the sender.", err=True)
    try:
        attempt = attempt_croc_receive(code=code, relay=relay, staging_root=staging_root)
    except KeyboardInterrupt:
        shutil.rmtree(staging_root)
        raise typer.Exit(code=130) from None
    if not attempt.transfer_started or attempt.returncode != 0:
        stop_unless_retryable(attempt=attempt, staging_root=staging_root)
        shutil.rmtree(staging_root)
        typer.echo(attempt.output, err=True)
        typer.echo("❌ Error: No file came through under this code. The sender must still be waiting, and each code works for one transfer.", err=True)
        raise typer.Exit(code=1)
    for decrypted_path in decrypt_received(staging_root=staging_root, mode=mode, password=password, one_time_gpg_home=None):
        typer.echo(typer.style("✅ Success: ", fg=typer.colors.GREEN) + f"Received and decrypted ==> {decrypted_path}")
