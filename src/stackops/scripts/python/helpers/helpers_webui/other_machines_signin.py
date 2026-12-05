import asyncio
from dataclasses import replace

from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import BaseRoute, Route

from stackops.scripts.python.helpers.helpers_webui.other_machines_constants import MACHINE_SIGN_IN_SECONDS
from stackops.scripts.python.helpers.helpers_webui.other_machines_links import LinkProblem, MachineLink, close_link, settle_session
from stackops.scripts.python.helpers.helpers_webui.other_machines_marker import MachineSummary, OpenedFrom
from stackops.scripts.python.helpers.helpers_webui.other_machines_plan import LinkPlan, encode_link_plan
from stackops.scripts.python.helpers.helpers_webui.other_machines_requests import LinkRefusal, SwitcherMemory, link_address, link_answer, openable_name, opener_for, read_fields
from stackops.scripts.python.helpers.helpers_webui.other_machines_sessions import adopt_run_session
from stackops.scripts.python.helpers.helpers_webui.other_machines_standin import start_standin, stop_standin
from stackops.scripts.python.helpers.helpers_webui.other_machines_watch import follow, port_in_use, port_pairs, press_reconnect
from stackops.scripts.python.helpers.helpers_webui.runs import Run


# A sign-in that asks a question: a password, a key's passphrase, a one-time code, a new host key. SSH then runs as a task in the activity
# panel, in a terminal, where the person answers (`other_machines_terminal.py`). The page starts that task with what the first route
# hands it, and the second route waits for the task's SSH to carry the other machine's web UI.
def sign_in_routes(links: dict[str, MachineLink], here: MachineSummary, opened_from: OpenedFrom | None, runs: dict[str, Run], memory: SwitcherMemory) -> list[BaseRoute]:
    async def sign_in(request: Request) -> JSONResponse:
        name = await openable_name(request=request, links=links, here=here, opened_from=opened_from)
        if isinstance(name, JSONResponse):
            return name
        async with memory.locks.setdefault(name, asyncio.Lock()):
            link = links.get(name)
            if link is not None and link.state == "connected":
                return JSONResponse({"address": link_address(link)})
            if link is not None:
                # SSH needs the port this server answers on while the connection is down.
                stop_standin(link)
                pair = (link.plan.tunnel_port, link.plan.remote_port)
            else:
                free = [pair for pair in port_pairs(name) if not port_in_use(pair[0])]
                if not free:
                    return JSONResponse(LinkRefusal(error=f"""None of the ports kept for {name} on this machine is free.""", offer=None), status_code=502)
                pair = free[0]
            plan = LinkPlan(
                name=name, tunnel_port=pair[0], remote_port=memory.ports.get(name, pair[1]), form=memory.forms.get(name, "unix"),
                opened_from=opener_for(request=request, here=here, name=name), again=name in memory.taught,
            )
            memory.taught.discard(name)
            memory.pending[name] = plan
        return JSONResponse({"arguments": ["webui", "--sign-in-to", encode_link_plan(plan)]})

    async def adopt(request: Request) -> JSONResponse:
        fields = await read_fields(request)
        if isinstance(fields, JSONResponse):
            return fields
        name = str(fields["name"])
        run = runs.get(str(fields.get("run_id")))
        plan = memory.pending.pop(name, None)
        if run is None or plan is None:
            return JSONResponse({"error": f"""No sign-in to {name} is waiting in the activity panel."""}, status_code=409)
        async with memory.locks.setdefault(name, asyncio.Lock()):
            result = await settle_session(plan=plan, session=adopt_run_session(run), batch=False, seconds=MACHINE_SIGN_IN_SECONDS)
            old = links.get(name)
            match result:
                case MachineLink():
                    if old is not None:
                        await close_link(old)
                    memory.asks.add(name)
                    links[name] = result
                    follow(links=links, link=result)
                # What the sign-in taught this server about the machine is used by the next one, which the page starts at once.
                case LinkProblem(reason="windows") if memory.forms.get(name) != "windows":
                    memory.forms[name] = "windows"
                    memory.taught.add(name)
                    result = replace(result, reason="asks")
                case LinkProblem(reason="other_port", port=int() as port) if memory.ports.get(name) != port:
                    memory.ports[name] = port
                    memory.taught.add(name)
                    result = replace(result, reason="asks")
                case LinkProblem():
                    if old is not None:

                        async def press() -> LinkProblem | None:
                            return await press_reconnect(links=links, link=old)

                        await start_standin(link=old, press=press)
        return link_answer(name=name, result=result, asks=memory.asks)

    return [Route("/api/other-machines/sign-in", sign_in, methods=["POST"]), Route("/api/other-machines/adopt", adopt, methods=["POST"])]
