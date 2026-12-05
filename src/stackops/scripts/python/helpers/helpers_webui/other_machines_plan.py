import re
from dataclasses import asdict, dataclass

from stackops.scripts.python.helpers.helpers_webui.constants import MACHINE_NAME_PATTERN, MACHINE_REMOTE_PATH
from stackops.scripts.python.helpers.helpers_webui.other_machines_constants import RemoteForm
from stackops.scripts.python.helpers.helpers_webui.other_machines_marker import LinkRequest, OpenedFrom, check_opened_from, decode_marker, encode_marker


# What one connection needs to be made, and to be made again later: the machine, the port pair, how its shell is spoken to, and what its web
# UI is told about this machine. `again` marks a sign-in in the activity terminal that follows one which only showed how the machine is
# reached: the terminal says so, since SSH asks its question a second time.
@dataclass(frozen=True)
class LinkPlan:
    name: str
    tunnel_port: int
    remote_port: int
    form: RemoteForm
    opened_from: OpenedFrom
    again: bool


# What follows `ssh` on its command line. No terminal is asked for on the other machine: what its command prints then arrives as it was
# printed, and the command sees its input end when the connection does. The tunnel is one port of this machine's loopback.
def ssh_arguments(plan: LinkPlan, options: tuple[str, ...]) -> list[str]:
    request: LinkRequest = {"opened_from": plan.opened_from, "port": plan.remote_port}
    words = f"""stackops webui --opened-from {encode_marker(request)}"""
    # Single quotes around the whole command and none inside it: whichever Unix shell the account has hands it to `sh` unchanged. A command
    # over SSH gets a bare PATH, so the places `stackops` and `uv` are installed to are put in front of it.
    command = words if plan.form == "windows" else f"""sh -c 'PATH="{MACHINE_REMOTE_PATH}" exec {words}'"""
    forward = f"""127.0.0.1:{plan.tunnel_port}:127.0.0.1:{plan.remote_port}"""
    return ["-T", *[part for option in options for part in ("-o", option)], "-L", forward, "--", plan.name, command]


# A plan as one word for a command line: how the activity terminal's SSH is told what to connect (`other_machines_terminal.py`).
def encode_link_plan(plan: LinkPlan) -> str:
    return encode_marker(asdict(plan))


def read_link_plan(marker: str) -> LinkPlan:
    fields = decode_marker(marker)
    name, tunnel_port, remote_port, form = fields.get("name"), fields.get("tunnel_port"), fields.get("remote_port"), fields.get("form")
    if not isinstance(name, str) or re.fullmatch(MACHINE_NAME_PATTERN, name) is None:
        raise ValueError("The marker does not hold a machine's name.")
    if not all(isinstance(port, int) and not isinstance(port, bool) and 0 < port < 65536 for port in (tunnel_port, remote_port)):
        raise ValueError("The marker does not hold the two ports of the connection.")
    assert isinstance(tunnel_port, int) and isinstance(remote_port, int)
    if form not in ("unix", "windows"):
        raise ValueError("The marker does not say how the other machine's shell is spoken to.")
    return LinkPlan(
        name=name, tunnel_port=tunnel_port, remote_port=remote_port, form="windows" if form == "windows" else "unix",
        opened_from=check_opened_from(fields.get("opened_from")), again=fields.get("again") is True,
    )
