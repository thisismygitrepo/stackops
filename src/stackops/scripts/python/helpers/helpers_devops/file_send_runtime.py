import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tempfile
import time
from typing import Literal, cast

import typer

CROC_PEER_CONNECTED_MARKER = "Sending ("
CROC_SEND_ATTEMPTS = 6
CROC_RETRY_GAP_SECONDS = 2.0


def send_with_receipts(
    *, path: str | None, text: str | None, code: str | None,
    backend: Literal["wormhole", "w", "croc", "c"], zip_folder: bool,
    qrcode: bool, relay: str | None, timeout: float | None, output_json: bool, story: str | None,
) -> None:
    environment = dict(os.environ)
    if backend in {"croc", "c"}:
        code = code or secrets.token_hex(16)
        arguments = ["croc", "--yes", "send"] if relay is None else ["croc", "--relay", relay, "--yes", "send"]
        if os.name == "nt":
            arguments.extend(["--code", code])
        else:
            environment["CROC_SECRET"] = code
        if zip_folder:
            arguments.append("--zip")
        if qrcode:
            arguments.append("--qrcode")
    else:
        arguments = ["uvx", "--from", "magic-wormhole", "wormhole", "send"]
        if code is not None:
            arguments.extend(["--code", code])
    if text is not None:
        arguments.extend(["--text", text])
    elif path is not None:
        target = Path(path).expanduser().resolve()
        if not target.exists():
            raise typer.BadParameter(f"Transfer path does not exist: {target}")
        arguments.append(str(target))

    deadline = None if timeout is None else time.monotonic() + timeout
    for attempts_left in reversed(range(CROC_SEND_ATTEMPTS)):
        dropped = _run_transfer(
            arguments=arguments, environment=environment, backend=backend, code=code, relay=relay, timeout=timeout, deadline=deadline,
            output_json=output_json, story=story, may_retry=backend in {"croc", "c"} and attempts_left > 0,
        )
        if not dropped:
            return
        typer.echo("⏳ croc dropped the connection before the receiver was reached. Trying again.", err=True)
        time.sleep(CROC_RETRY_GAP_SECONDS)


def _run_transfer(
    *, arguments: list[str], environment: dict[str, str], backend: Literal["wormhole", "w", "croc", "c"], code: str | None, relay: str | None,
    timeout: float | None, deadline: float | None, output_json: bool, story: str | None, may_retry: bool,
) -> bool:
    with tempfile.NamedTemporaryFile(mode="w+b", delete_on_close=False) as log:
        try:
            process = subprocess.Popen(arguments, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, env=environment)  # pylint: disable=consider-using-with  # terminated and reaped in the finally block below
        except OSError as failure:
            typer.echo(f"Unable to start transfer: {failure}", err=True)
            raise typer.Exit(1) from None
        announced = False
        # The story already says what croc prints while it waits, and that would push the QR code off the screen.
        display_offset: int | None = 0 if story is None else None
        try:
            while True:
                returncode = process.poll()
                output = Path(log.name).read_text(encoding="utf-8", errors="replace")
                # A receiver that made up the code looks for its sender again and again. croc ends with EOF when it starts during one of those looks.
                if may_retry and returncode not in (None, 0) and CROC_PEER_CONNECTED_MARKER not in output and output.rstrip().endswith("EOF"):
                    return True
                if display_offset is None:
                    connected_at = output.find(CROC_PEER_CONNECTED_MARKER)
                    if connected_at != -1:
                        display_offset = connected_at
                    elif returncode is not None:
                        display_offset = 0
                if display_offset is not None and len(output) > display_offset:
                    sys.stderr.write(output[display_offset:])
                    sys.stderr.flush()
                    display_offset = len(output)
                if code is None:
                    match = re.search(r"Wormhole code is:\s*([A-Za-z0-9-]+)", output)
                    if match is not None:
                        code = cast(str, match.group(1))
                if code is not None and not announced:
                    if output_json:
                        typer.echo(json.dumps({"status": "waiting", "backend": "croc" if backend in {"croc", "c"} else "wormhole", "code": code, "relay": relay, "pid": process.pid} | ({} if story is None else {"story": story})))
                    elif story is None:
                        typer.echo(f"Transfer code: {code}" + (f" (relay {relay})" if relay is not None else ""), err=True)
                    announced = True
                if returncode is not None:
                    if output_json:
                        typer.echo(json.dumps({"status": "completed" if returncode == 0 else "failed", "code": code, "returncode": returncode}))
                    if returncode != 0:
                        raise typer.Exit(returncode if returncode > 0 else 128 - returncode)
                    return False
                if deadline is not None and time.monotonic() >= deadline:
                    if output_json:
                        typer.echo(json.dumps({"status": "timed_out", "code": code, "pid": process.pid}))
                    typer.echo(f"Transfer exceeded {timeout}s.", err=True)
                    raise typer.Exit(124)
                time.sleep(0.1)
        except KeyboardInterrupt:
            raise typer.Exit(130) from None
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
