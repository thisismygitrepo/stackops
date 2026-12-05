import os
import platform
import shutil
import subprocess

from stackops.scripts.python.helpers.helpers_webui.other_machines_constants import MACHINE_TERMINAL_SSH_OPTIONS
from stackops.scripts.python.helpers.helpers_webui.other_machines_plan import read_link_plan, ssh_arguments


# What `stackops webui --sign-in-to` runs as a task in the activity panel: the SSH connection to another machine, in a terminal, so that a
# password, a key's passphrase, a one-time code or a new host key can be answered there. The server reads the access link from what this
# prints and the page carries on (`other_machines_routes.py`). Ending the task ends the connection, not the web UI on the other machine.
def run_terminal_ssh(marker: str) -> int:
    try:
        plan = read_link_plan(marker)
    except ValueError as error:
        print(f"""Reading what to connect failed: {error}""", flush=True)
        return 2
    ssh = shutil.which("ssh")
    if ssh is None:
        print("This machine has no `ssh` command to reach other machines with.", flush=True)
        return 127
    if plan.again:
        print(f"""Connecting to {plan.name} once more: the first connection showed how its web UI is reached. Answer again what SSH asks.""", flush=True)
    else:
        print(f"""Connecting to {plan.name}. Answer here what SSH asks. The page goes on by itself once the connection is up.""", flush=True)
    argv = [ssh, *ssh_arguments(plan=plan, options=MACHINE_TERMINAL_SSH_OPTIONS)]
    if platform.system() == "Windows":
        return subprocess.call(argv)
    os.execv(ssh, argv)
