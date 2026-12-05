import asyncio
import ipaddress
from dataclasses import dataclass
from typing import Literal, TypedDict, cast
from urllib.parse import urlsplit

from starlette.requests import Request
from starlette.responses import JSONResponse

from stackops.scripts.python.helpers.helpers_webui.constants import LOOPBACK_HOSTS
from stackops.scripts.python.helpers.helpers_webui.other_machines_constants import MACHINE_IDLE_STOP_SECONDS, RemoteForm
from stackops.scripts.python.helpers.helpers_webui.other_machines_hosts import read_ssh_hosts
from stackops.scripts.python.helpers.helpers_webui.other_machines_links import LinkProblem, MachineLink
from stackops.scripts.python.helpers.helpers_webui.other_machines_marker import MachineSummary, OpenedFrom
from stackops.scripts.python.helpers.helpers_webui.other_machines_plan import LinkPlan
from stackops.scripts.python.helpers.helpers_webui.other_machines_prepare import MachineStep


# Why a machine did not open, and what the page does next about it, if something would help: a step to take on the machine, or the sign-in
# in the activity terminal.
class LinkRefusal(TypedDict):
    error: str
    offer: MachineStep | Literal["sign_in"] | None


# What a server learned about machines since it started: which run Windows, the port of a web UI that was already running, whose sign-in
# asks a question, the sign-ins handed to the activity terminal that have not come back yet, and the machines whose last sign-in only
# showed how they are reached. `locks` lets one thing at a time happen to a machine, so a second press joins what the first one started.
@dataclass
class SwitcherMemory:
    locks: dict[str, asyncio.Lock]
    forms: dict[str, RemoteForm]
    ports: dict[str, int]
    asks: set[str]
    pending: dict[str, LinkPlan]
    taught: set[str]


def link_address(link: MachineLink) -> str:
    assert link.session.link is not None
    return f"""http://127.0.0.1:{link.plan.tunnel_port}/?token={link.session.link[1]}"""


async def read_fields(request: Request) -> dict[str, object] | JSONResponse:
    if request.headers.get("content-type") != "application/json":
        return JSONResponse({"error": "Send the machine's name as application/json."}, status_code=415)
    body: object = await request.json()
    fields = cast(dict[str, object], body) if isinstance(body, dict) else {}
    if not isinstance(fields.get("name"), str):
        return JSONResponse({"error": "`name` must be the machine's name in the SSH config."}, status_code=400)
    return fields


# Why this server opens no machine for the browser that asks, if it does not. A tunnel ends on this machine's loopback, so only a browser on
# this machine reaches it: not one on another device, nor one behind a proxy on this machine, whose Host is then not a loopback name. A tunnel
# made on a machine that was itself opened from another one would end there, out of reach of the person's browser too.
def closed_for(request: Request, here: MachineSummary, opened_from: OpenedFrom | None) -> str | None:
    if opened_from is not None:
        return f"""This page shows {here["name"]}, opened from {opened_from["name"]}. Go back there to open another machine."""
    from_loopback = request.client is not None and ipaddress.ip_address(request.client.host).is_loopback
    if not from_loopback or urlsplit(f"""http://{request.headers.get("host", "")}""").hostname not in LOOPBACK_HOSTS:
        return f"""This page is open through the network, where a browser cannot reach the tunnel to another machine. Open it at localhost on {here["name"]} to switch machines."""
    return None


# The machine a request names, if this server may open it for the browser that asks.
async def openable_name(request: Request, links: dict[str, MachineLink], here: MachineSummary, opened_from: OpenedFrom | None) -> str | JSONResponse:
    fields = await read_fields(request)
    if isinstance(fields, JSONResponse):
        return fields
    name = str(fields["name"])
    closed = closed_for(request=request, here=here, opened_from=opened_from)
    if closed is not None:
        return JSONResponse({"error": closed}, status_code=409)
    # Only a name the SSH config lists is handed to SSH, never text as it came from the page.
    if name not in links and name not in {host["name"] for host in await asyncio.to_thread(read_ssh_hosts)}:
        return JSONResponse({"error": f"""The SSH config has no machine named {name}."""}, status_code=404)
    return name


# What the other machine's web UI is told about this one. The address is the one this server has in the browser that asked: where the
# other machine's page sends the person back.
def opener_for(request: Request, here: MachineSummary, name: str) -> OpenedFrom:
    return {"name": here["name"], "address": f"""http://{request.headers.get("host", "")}/""", "machine": name, "idle_stop_seconds": MACHINE_IDLE_STOP_SECONDS}


def link_answer(name: str, result: MachineLink | LinkProblem, asks: set[str]) -> JSONResponse:
    match result:
        case MachineLink():
            return JSONResponse({"address": link_address(result)})
        case LinkProblem(reason="missing"):
            return JSONResponse(LinkRefusal(error=result.message, offer="install"), status_code=502)
        case LinkProblem(reason="outdated"):
            return JSONResponse(LinkRefusal(error=result.message, offer="update"), status_code=502)
        case LinkProblem(reason="asks"):
            asks.add(name)
            return JSONResponse(LinkRefusal(error=result.message, offer="sign_in"), status_code=502)
        case LinkProblem():
            return JSONResponse(LinkRefusal(error=result.message, offer=None), status_code=502)
