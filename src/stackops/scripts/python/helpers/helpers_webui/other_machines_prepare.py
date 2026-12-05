import asyncio
import base64
import subprocess
from typing import Literal

from stackops.scripts.python.helpers.helpers_webui.constants import (
    MACHINE_INSTALL_COMMAND,
    MACHINE_PREPARE_SECONDS,
    MACHINE_REMOTE_PATH,
    MACHINE_SSH_OPTIONS,
    MACHINE_UPDATE_COMMAND,
)
from stackops.scripts.python.helpers.helpers_webui.other_machines_constants import (
    MACHINE_WINDOWS_INSTALL_SCRIPT,
    MACHINE_WINDOWS_SHELL,
    MACHINE_WINDOWS_UPDATE_COMMAND,
    WINDOWS_NO_SH,
)
from stackops.scripts.python.helpers.helpers_webui.other_machines_links import LinkProblem, find_ssh, read_last_words

# What the page offers to run on a machine that cannot be opened yet: StackOps installed where it is missing, updated where it is too old.
type MachineStep = Literal["install", "update"]


# The step runs over SSH without a terminal, so anything that would ask a question there fails at once instead of waiting for an answer.
# It is sent the way a Unix shell takes it first. A machine that answers that it has no `sh` runs Windows and is sent its own form.
async def prepare_machine(name: str, step: MachineStep) -> LinkProblem | None:
    found = find_ssh()
    if isinstance(found, LinkProblem):
        return found
    ssh, environment = found
    match step:
        case "install":
            # PowerShell reads an encoded command as UTF-16.
            encoded = base64.b64encode(MACHINE_WINDOWS_INSTALL_SCRIPT.encode("utf-16-le")).decode()
            command, windows_command, doing = MACHINE_INSTALL_COMMAND, f"""{MACHINE_WINDOWS_SHELL} {encoded}""", "Installing"
        case "update":
            command, windows_command, doing = MACHINE_UPDATE_COMMAND, MACHINE_WINDOWS_UPDATE_COMMAND, "Updating"
    options = [part for option in MACHINE_SSH_OPTIONS for part in ("-o", option)]
    for remote_command in (f"""sh -c 'PATH="{MACHINE_REMOTE_PATH}"; {command}'""", windows_command):
        try:
            finished = await asyncio.to_thread(
                subprocess.run,
                [ssh, "-T", *options, "--", name, remote_command],
                env={**environment, "SSH_ASKPASS_REQUIRE": "never"},
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                timeout=MACHINE_PREPARE_SECONDS,
                start_new_session=True,
                check=False,
            )
        except subprocess.TimeoutExpired:
            return LinkProblem(reason="failed", message=f"""{doing} StackOps on {name} did not finish within {MACHINE_PREPARE_SECONDS / 60:.0f} minutes.""", port=None)
        # PowerShell may end with 0 after it did not find `sh`, so what it said is looked at first.
        no_sh = WINDOWS_NO_SH.encode() in finished.stdout
        if finished.returncode == 0 and not no_sh:
            return None
        if not no_sh:
            break
    said = read_last_words(bytearray(finished.stdout))
    return LinkProblem(reason="failed", message=f"""{doing} StackOps on {name} stopped with exit code {finished.returncode}. It said: {said}""", port=None)
