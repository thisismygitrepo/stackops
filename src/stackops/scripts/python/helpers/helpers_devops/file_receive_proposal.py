import json
import shutil
import time
from contextlib import ExitStack
from pathlib import Path

import typer

from stackops.scripts.python.helpers.helpers_devops.file_receive_encrypted import (
    attempt_croc_receive,
    decrypt_received,
    make_receiving_folder,
    stop_unless_retryable,
)
from stackops.scripts.python.helpers.helpers_devops.file_transfer_programs import require_programs
from stackops.scripts.python.helpers.helpers_devops.file_transfer_proposal import make_up_secret, show_qr_code
from stackops.utils.cloud.encryption import EncryptionMode

SENDER_RETRY_GAP_SECONDS = 10.0
NO_SENDER_YET_MARKER = "local discovery failed"


def receive_with_proposed_secrets(*, output_json: bool, mode: EncryptionMode) -> None:
    require_programs(("croc", "gpg"))
    with ExitStack() as until_received:
        _propose_and_receive(output_json=output_json, mode=mode, until_received=until_received)


def _propose_and_receive(*, output_json: bool, mode: EncryptionMode, until_received: ExitStack) -> None:
    code = make_up_secret()
    one_time_gpg_home: Path | None = None
    password: str | None = None
    proposal: dict[str, str | bool] = {"status": "waiting", "encryption": mode, "code": code}
    match mode:
        case "symmetric":
            password = make_up_secret()
            proposal["password"] = password
            send_command = f"devops network send <path> --code {code} --encryption symmetric --password {password}"
            qr_holds = "the code and password"
        case "asymmetric":
            from stackops.scripts.python.helpers.helpers_devops.file_receive_key import find_receiving_key

            key = find_receiving_key()
            qr_holds = "the code and the key to encrypt to"
            if key is None:
                from stackops.scripts.python.helpers.helpers_devops.gpg_one_time_key import one_time_key

                made_key = until_received.enter_context(one_time_key())
                one_time_gpg_home = made_key.gpg_home
                proposal["public_key"] = made_key.public_key
                proposal["post_quantum"] = False
                send_command = f"devops network send <path> --code {code} --public-key {made_key.public_key}"
                typer.echo("🔑 This machine has no GPG key that can decrypt, so a one-time key was made. The sender needs nothing beforehand, and the key is deleted when this ends.", err=True)
            else:
                proposal["recipient"] = key.recipient
                proposal["post_quantum"] = key.post_quantum
                send_command = f"devops network send <path> --code {code} --encryption asymmetric --recipient {key.recipient}"
                typer.echo(f"🔑 The sender encrypts to this machine's key {key.user_id}. It needs that public key, imported and trusted.", err=True)
            if key is not None and key.post_quantum:
                typer.echo("🛡️ Post-quantum: yes. The sender encrypts to this key's Kyber subkey, so it needs GnuPG 2.5 or newer.", err=True)
            else:
                typer.echo("⚠️ Post-quantum: no. The key has no Kyber subkey that this gpg can use; the default symmetric mode is quantum-resistant.", err=True)
    proposal["send_command"] = send_command
    if output_json:
        typer.echo(json.dumps(proposal))
    else:
        show_qr_code(send_command)
        typer.echo(f"📱 Scan it: it holds the send command with {qr_holds}. Run that where the file is, with <path> replaced.", err=True)
    typer.echo("⏳ Waiting for the sender. It can start any time; press Ctrl-C to stop.", err=True)

    staging_root = make_receiving_folder()
    reported_problem: str | None = None
    try:
        while True:
            attempt = attempt_croc_receive(code=code, relay=None, staging_root=staging_root)
            if attempt.transfer_started and attempt.returncode == 0:
                break
            stop_unless_retryable(attempt=attempt, staging_root=staging_root)
            problem = attempt.output.splitlines()[-1] if attempt.output != "" else f"croc exited with code {attempt.returncode}"
            if NO_SENDER_YET_MARKER not in problem and problem != reported_problem:
                typer.echo(f"⚠️ croc: {problem} (still retrying)", err=True)
                reported_problem = problem
            time.sleep(SENDER_RETRY_GAP_SECONDS)
    except KeyboardInterrupt:
        shutil.rmtree(staging_root)
        raise typer.Exit(code=130) from None

    decrypted_paths = decrypt_received(staging_root=staging_root, mode=mode, password=password, one_time_gpg_home=one_time_gpg_home)
    if output_json:
        typer.echo(json.dumps({"status": "completed", "paths": [str(decrypted_path) for decrypted_path in decrypted_paths]}))
    else:
        for decrypted_path in decrypted_paths:
            typer.echo(typer.style("✅ Success: ", fg=typer.colors.GREEN) + f"Received and decrypted ==> {decrypted_path}")
