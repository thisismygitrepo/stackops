import errno
import os
import tempfile
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import cast

from stackops.scripts.python.helpers.helpers_webui.cloud_copy_constants import PASSWORD_FOLDER_PREFIX, PASSWORD_PIPE_NAME, PASSWORD_POLL_SECONDS, PASSWORD_WAIT_SECONDS


@dataclass(frozen=True)
class PasswordRefusal:
    status: int
    message: str


# Where the run reads the password from, to be given to it as `--password-file`.
@dataclass(frozen=True)
class PasswordOffer:
    path: str


# Hands the password to whoever opens the pipe to read, once, then takes the pipe away. A run that never comes for it loses it after a wait.
def _hand_over(pipe: Path, password: str) -> None:
    deadline = time.monotonic() + PASSWORD_WAIT_SECONDS
    try:
        while time.monotonic() < deadline:
            try:
                descriptor = os.open(pipe, os.O_WRONLY | os.O_NONBLOCK)
            except OSError as error:
                # Nobody has the pipe open to read yet.
                if error.errno != errno.ENXIO:
                    raise
                time.sleep(PASSWORD_POLL_SECONDS)
                continue
            os.set_blocking(descriptor, True)
            with os.fdopen(descriptor, "w", encoding="utf-8") as writer:
                writer.write(password)
            return
    finally:
        pipe.unlink(missing_ok=True)
        pipe.parent.rmdir()


# A password typed in the page, on its way to one run. A run's arguments are listed in the Activity panel and kept with the run, so the
# password must not be one of them. It is held in this process and offered through a named pipe in a folder only this user can open: the
# command reads it as its `--password-file`, once, and nothing of it is ever written to disk.
def offer_password(body: object) -> PasswordOffer | PasswordRefusal:
    password = cast(dict[str, object], body).get("password") if isinstance(body, dict) else None
    if not isinstance(password, str) or password == "":
        return PasswordRefusal(status=400, message="Type a password first.")
    # GPG reads the password as one line, so anything after a line break would be dropped without a word.
    if "\n" in password or "\r" in password:
        return PasswordRefusal(status=400, message="A password cannot hold a line break.")
    if not hasattr(os, "mkfifo"):
        return PasswordRefusal(status=501, message="A typed password cannot be handed over on this system. The command asks for it in the console instead.")
    pipe = Path(tempfile.mkdtemp(prefix=PASSWORD_FOLDER_PREFIX)) / PASSWORD_PIPE_NAME
    os.mkfifo(pipe, 0o600)
    threading.Thread(target=_hand_over, args=(pipe, password), name="stackops-webui-cloud-copy-password", daemon=True).start()
    return PasswordOffer(path=str(pipe))
