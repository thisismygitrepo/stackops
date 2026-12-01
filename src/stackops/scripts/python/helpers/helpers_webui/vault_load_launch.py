import shlex
import sys

from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_load_constants import (
    BANNER_FORMAT,
    BANNER_NAMES_SHOWN,
    LOAD_COMMAND,
    SCRIPT_SEPARATOR,
    STACKOPS_ENTRY,
    TAKE_FUNCTION,
    WINDOWS_LINK_LIMIT,
    LoadStart,
)


# What the terminal prints before its first prompt: that it holds values from the vault, under which names, and for how long.
def _banner(names: list[str]) -> list[str]:
    shown = ", ".join(names[:BANNER_NAMES_SHOWN])
    more = f""" and {len(names) - BANNER_NAMES_SHOWN} more""" if len(names) > BANNER_NAMES_SHOWN else ""
    count = "1 variable from your vault is" if len(names) == 1 else f"""{len(names)} variables from your vault are"""
    return [f"""{count} set in this terminal: {shown}{more}""", "Programs you start here can read them. They are gone when this terminal closes."]


# The arguments of the run that ends in `tail`, a shell or a program, with every link's secrets defined for it. `links` are the arguments of
# each `devops vault load` call and `names` what they define together.
# The first call always carries the rest in its --command. With one call and a program, that is the program line as it was typed: the
# command used the way its help says. Otherwise it is a short script. On macOS and Linux the script takes each further call's variables in
# through the handoff a shell uses, then says what the terminal holds and becomes the shell or the program. The runner's own handoff path is
# dropped first, so nothing started in that terminal inherits it.
# On Windows a run has no handoff, so each call starts the next one. Not tried on a Windows machine.
def launch_arguments(system_name: str, links: list[list[str]], start: LoadStart, tail: list[str], typed: str, names: list[str]) -> list[str] | VaultProblem:
    first = [*LOAD_COMMAND, *links[0]]
    if start == "program" and len(links) == 1:
        return [*first, "--command", typed]
    if system_name == "Windows":
        if len(links) > WINDOWS_LINK_LIMIT:
            return VaultProblem(status=422, message=f"""On Windows one start takes up to {WINDOWS_LINK_LIMIT} logins. {len(links)} are ticked, so untick some.""")
        command = shlex.join(tail)
        for link in reversed(links[1:]):
            command = shlex.join([sys.executable, "-c", STACKOPS_ENTRY, *LOAD_COMMAND, *link, "--command", command])
        return [*first, "--command", command]
    script = [
        *([TAKE_FUNCTION] if len(links) > 1 else []),
        *(f"""take {shlex.join([str(position), sys.executable, "-c", STACKOPS_ENTRY, *LOAD_COMMAND, *link])}""" for position, link in enumerate(links[1:], start=1)),
        "unset OP_PROGRAM_PATH",
        *([f"""printf '{BANNER_FORMAT}' {shlex.join(_banner(names))}"""] if start == "shell" else []),
        f"""exec {shlex.join(tail)}""",
    ]
    return [*first, "--command", shlex.join(["bash", "-c", SCRIPT_SEPARATOR.join(script)])]
