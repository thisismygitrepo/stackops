import os
import secrets
import shutil
import string
import subprocess
import sys
from typing import Final

import typer

SECRET_ALPHABET: Final[str] = string.ascii_letters + string.digits
SECRET_LENGTH: Final[int] = 32
LINES_BELOW_QR_CODE: Final[int] = 4


def make_up_secret() -> str:
    return "".join(secrets.choice(SECRET_ALPHABET) for _ in range(SECRET_LENGTH))


def _draw_qr_from_stdin() -> None:
    # This body is serialized for a subprocess without the module globals.
    import sys  # pylint: disable=redefined-outer-name,reimported

    import qrcode

    qr = qrcode.QRCode(error_correction=qrcode.ERROR_CORRECT_L, border=4)
    qr.add_data(sys.stdin.read())
    qr.make(fit=True)
    qr.print_ascii(out=sys.stdout, tty=False, invert=False)


def show_qr_code(content: str) -> None:
    from stackops.utils.meta import lambda_to_python_script

    worker_source = lambda_to_python_script(
        lambda: _draw_qr_from_stdin(),  # pylint: disable=unnecessary-lambda  # The helper parses the lambda's call expression.
        in_global=True,
        import_module=False,
    )
    drawing = subprocess.run(
        ["uv", "run", "--no-project", "--python", sys.executable, "--with", "qrcode", "python", "-c", worker_source],
        input=content,
        capture_output=True,
        encoding="utf-8",
        env={**os.environ, "PYTHONUTF8": "1"},
        check=False,
    )
    if drawing.returncode != 0:
        typer.echo(f"❌ Error: Could not draw the QR code: {drawing.stderr.strip()}", err=True)
        typer.echo("Use --json to print what it holds as text instead.", err=True)
        raise typer.Exit(code=1)
    rows = drawing.stdout.splitlines()
    for row in rows:
        typer.echo(f"\x1b[30;107m{row}\x1b[0m")
    window = shutil.get_terminal_size()
    needed_columns = max(len(row) for row in rows)
    needed_lines = len(rows) + LINES_BELOW_QR_CODE
    if sys.stdout.isatty() and (window.columns < needed_columns or window.lines < needed_lines):
        typer.echo(f"⚠️ This window is {window.columns}x{window.lines}. Enlarge it to {needed_columns}x{needed_lines} to see the whole QR code.", err=True)
