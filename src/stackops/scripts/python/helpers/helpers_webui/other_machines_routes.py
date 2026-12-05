import asyncio
from collections.abc import Awaitable, Callable
from typing import TypedDict

from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import BaseRoute, Route

from stackops.scripts.python.helpers.helpers_webui.other_machines_closing import closing_routes
from stackops.scripts.python.helpers.helpers_webui.other_machines_constants import MACHINE_IDLE_STOP_SECONDS
from stackops.scripts.python.helpers.helpers_webui.other_machines_hosts import SshHost, read_ssh_hosts
from stackops.scripts.python.helpers.helpers_webui.other_machines_links import LinkProblem, LinkView, MachineLink, describe_link
from stackops.scripts.python.helpers.helpers_webui.other_machines_marker import MachineSummary, OpenedFrom
from stackops.scripts.python.helpers.helpers_webui.other_machines_prepare import MachineStep, prepare_machine
from stackops.scripts.python.helpers.helpers_webui.other_machines_requests import LinkRefusal, SwitcherMemory, closed_for, link_answer, openable_name, opener_for
from stackops.scripts.python.helpers.helpers_webui.other_machines_signin import sign_in_routes
from stackops.scripts.python.helpers.helpers_webui.other_machines_stay import kept_server_routes
from stackops.scripts.python.helpers.helpers_webui.other_machines_watch import open_link, press_reconnect
from stackops.scripts.python.helpers.helpers_webui.runs import Run


# One machine of the SSH config as the page lists it. `there` is who answered on it when it was last connected from here, `link` is what its
# connection is doing now, and `asks` says its sign-in asked a question before, so the next one starts in the activity terminal.
class MachineRow(TypedDict):
    name: str
    address: str
    there: MachineSummary | None
    link: LinkView | None
    asks: bool


# The machine switcher at the top of the app view. Opening a machine finds or starts its own web UI over SSH and forwards a port to it; the
# page then goes to that port, so everything it shows and runs is that machine's. The web UI there outlives the connection, and this server
# makes the connection again when it drops (`other_machines_watch.py`). `links` holds the machines opened from this server, and `runs` its
# activity tasks: a sign-in that asks a question is one of them (`other_machines_signin.py`). A server that was itself opened from another
# machine also gets the routes that are about its own life (`other_machines_stay.py`).
def other_machines_routes(links: dict[str, MachineLink], here: MachineSummary, opened_from: OpenedFrom | None, runs: dict[str, Run]) -> list[BaseRoute]:
    memory = SwitcherMemory(locks={}, forms={}, ports={}, asks=set(), pending={}, taught=set())

    # Reading the list contacts no machine: it reads the SSH config and what this server holds.
    async def list_machines(request: Request) -> JSONResponse:
        closed = closed_for(request=request, here=here, opened_from=opened_from)
        hosts: list[SshHost] = [] if closed is not None else await asyncio.to_thread(read_ssh_hosts)
        listed = {host["name"] for host in hosts}
        # A machine that is open stays listed after its name leaves the SSH config, so that it can still be disconnected.
        hosts.extend({"name": name, "address": ""} for name in links if name not in listed)
        rows: list[MachineRow] = []
        for host in hosts:
            link = links.get(host["name"])
            rows.append(
                {
                    "name": host["name"], "address": host["address"], "there": None if link is None else link.there,
                    "link": None if link is None else describe_link(link), "asks": host["name"] in memory.asks,
                }
            )
        return JSONResponse({"here": here, "closed": closed, "machines": rows, "idle_stop_seconds": MACHINE_IDLE_STOP_SECONDS})

    async def list_links(_request: Request) -> JSONResponse:
        return JSONResponse({"links": {name: describe_link(link) for name, link in links.items()}})

    # Opens a machine, or makes its connection again: the button. A machine whose sign-in asks a question is not tried without a terminal.
    async def open_for(request: Request, name: str) -> MachineLink | LinkProblem:
        link = links.get(name)
        if (name in memory.asks and link is None) or (link is not None and link.terminal and link.state != "connected"):
            return LinkProblem(reason="asks", message=f"""{name} asks a question at sign-in.""", port=None)
        if link is None:
            return await open_link(links=links, forms=memory.forms, ports=memory.ports, name=name, opened_from=opener_for(request=request, here=here, name=name))
        return await press_reconnect(links=links, link=link) or link

    async def connect(request: Request) -> JSONResponse:
        name = await openable_name(request=request, links=links, here=here, opened_from=opened_from)
        if isinstance(name, JSONResponse):
            return name
        async with memory.locks.setdefault(name, asyncio.Lock()):
            result = await open_for(request=request, name=name)
        return link_answer(name=name, result=result, asks=memory.asks)

    # Takes the step on the machine, then opens it. A machine the step did not make openable is not offered the same step again.
    def prepare_route(step: MachineStep) -> Callable[[Request], Awaitable[JSONResponse]]:
        async def prepare(request: Request) -> JSONResponse:
            name = await openable_name(request=request, links=links, here=here, opened_from=opened_from)
            if isinstance(name, JSONResponse):
                return name
            async with memory.locks.setdefault(name, asyncio.Lock()):
                problem = await prepare_machine(name=name, step=step)
                result = problem if problem is not None else await open_for(request=request, name=name)
            match result:
                case LinkProblem(reason="missing"):
                    return JSONResponse(LinkRefusal(error=f"""StackOps is installed on {name}, yet an SSH command there still does not find `stackops`.""", offer=None), status_code=502)
                case LinkProblem(reason="outdated"):
                    return JSONResponse(LinkRefusal(error=f"""{name} now has the newest StackOps it can get, and that is still too old to be opened from another machine.""", offer=None), status_code=502)
                case _:
                    return link_answer(name=name, result=result, asks=memory.asks)

        return prepare

    return [
        Route("/api/other-machines", list_machines, methods=["GET"]),
        Route("/api/other-machines/links", list_links, methods=["GET"]),
        Route("/api/other-machines/connect", connect, methods=["POST"]),
        *sign_in_routes(links=links, here=here, opened_from=opened_from, runs=runs, memory=memory),
        Route("/api/other-machines/install", prepare_route(step="install"), methods=["POST"]),
        Route("/api/other-machines/update", prepare_route(step="update"), methods=["POST"]),
        *closing_routes(links=links),
        *kept_server_routes(opened_from=opened_from, runs=runs),
    ]
