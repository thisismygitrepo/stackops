import os
import shutil
import subprocess
import sys
from dataclasses import dataclass

from stackops.scripts.python.helpers.helpers_webui.machine_autostart_constants import SUDO_SECONDS
from stackops.scripts.python.helpers.helpers_webui.machine_autostart_model import PasswordWanted, StartupProblem


# A command that sudo let through: how it ended and what it said.
@dataclass(frozen=True)
class AdministratorRan:
    returncode: int
    said: str


# One command as the administrator, through sudo. Without a password it is tried the way that never asks, which is all it takes where sudo
# wants none; where it wants one the answer is `PasswordWanted`, and the page asks. A password is handed to sudo on its input, once: it is
# never part of a command line or an environment, and nothing here keeps or prints it. sudo answers in English whatever the computer's
# language is, so what it says can be told apart. A server that is the administrator already runs the command as it is.
def run_as_administrator(command: list[str], password: str | None) -> AdministratorRan | PasswordWanted | StartupProblem:
    plain = {**os.environ, "LC_ALL": "C"}
    try:
        if sys.platform != "win32" and os.geteuid() == 0:
            process = subprocess.run(command, capture_output=True, text=True, check=False, stdin=subprocess.DEVNULL, env=plain, timeout=SUDO_SECONDS)
            return AdministratorRan(returncode=process.returncode, said=_said(process.stderr or process.stdout))
        sudo = shutil.which("sudo")
        if sudo is None:
            return StartupProblem(reason="refused", message="This computer has no sudo, so StackOps cannot make an administrator's change here.")
        if password is None:
            process = subprocess.run([sudo, "-n", "--", *command], capture_output=True, text=True, check=False, stdin=subprocess.DEVNULL, env=plain, timeout=SUDO_SECONDS)
        else:
            process = subprocess.run([sudo, "-S", "-p", "", "--", *command], capture_output=True, text=True, check=False, input=f"""{password}\n""", env=plain, timeout=SUDO_SECONDS)
    except subprocess.TimeoutExpired:
        return StartupProblem(reason="failed", message=f"""sudo did not answer within {SUDO_SECONDS} seconds.""")
    lines = [line.strip() for line in process.stderr.splitlines()]
    own = [line for line in lines if line.startswith(("sudo: ", "Sorry, "))]
    # sudo says these two without its name in front.
    if process.returncode != 0 and any("is not in the sudoers file" in line or "is not allowed to execute" in line for line in lines):
        return StartupProblem(reason="refused", message="This account may not act as an administrator on this computer.")
    if process.returncode != 0 and password is None and any("a password is required" in line or "a terminal is required" in line for line in own):
        return PasswordWanted(refused=False)
    if process.returncode != 0 and password is not None and any("try again" in line or "incorrect password" in line or "no password was provided" in line for line in own):
        return PasswordWanted(refused=True)
    if process.returncode != 0 and own:
        return StartupProblem(reason="failed", message=f"""sudo did not run it: {_said(own[-1].removeprefix("sudo: "))}""")
    return AdministratorRan(returncode=process.returncode, said=_said(process.stderr or process.stdout))


def _said(text: str) -> str:
    return " ".join(text.split())
