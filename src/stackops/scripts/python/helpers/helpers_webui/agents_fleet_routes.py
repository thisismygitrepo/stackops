import asyncio
import json
import time
from pathlib import Path
from typing import cast

from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.agents_fleet_constants import FLEET_KEPT_SECONDS, FLEET_SHOWN_FILE
from stackops.scripts.python.helpers.helpers_webui.agents_fleet_read import AskProblem, MachineAnswer, ask_agent, read_machine
from stackops.scripts.python.helpers.helpers_webui.agents_fleet_ssh import CommandForm, find_ssh
from stackops.scripts.python.helpers.helpers_webui.other_machines_hosts import read_host_route, read_ssh_hosts

NO_SSH = "This machine has no `ssh` program to read other machines with."


# The machines switched on for the view. Kept on this machine and not in the browser, so that the choice is the same in every browser and
# on every port, and so that the server itself refuses to contact a machine nobody switched on.
def read_shown() -> list[str]:
    if not FLEET_SHOWN_FILE.is_file():
        return []
    return [name for name in cast(list[object], json.loads(FLEET_SHOWN_FILE.read_text(encoding="utf-8"))) if isinstance(name, str)]


# What the agents-across-machines view reads beyond what its commands print. Its routes sit under /api/agents/fleet.
# Listing the machines contacts nothing. Reading one and asking one of its agents sign in there with the person's keys, so both are POSTs,
# which a link from another site cannot set off (`access_guard.py`), and both are refused for a machine that is not switched on.
def agents_fleet_routes() -> list[Route]:
    answers: dict[str, MachineAnswer] = {}
    forms: dict[str, CommandForm] = {}
    locks: dict[str, asyncio.Lock] = {}

    async def list_machines(_request: Request) -> JSONResponse:
        hosts = await asyncio.to_thread(read_ssh_hosts)
        shown = read_shown()
        return JSONResponse(
            {
                "machines": [{"name": host["name"], "address": host["address"], "shown": host["name"] in shown} for host in hosts],
                "ssh": find_ssh() is not None, "settings_file": str(Path.home().joinpath(".ssh", "config")), "kept_seconds": FLEET_KEPT_SECONDS,
            }
        )

    async def read_body(request: Request) -> dict[str, object] | JSONResponse:
        if request.headers.get("content-type") != "application/json":
            return JSONResponse({"error": "Send the request as application/json."}, status_code=415)
        body: object = await request.json()
        if not isinstance(body, dict) or not isinstance(cast(dict[str, object], body).get("name"), str):
            return JSONResponse({"error": "`name` must be the machine's name in the SSH config."}, status_code=400)
        return cast(dict[str, object], body)

    # Only a name the SSH config lists is handed to SSH, never text as it came from the page, and only one that is switched on.
    async def shown_name(body: dict[str, object]) -> str | JSONResponse:
        name = str(body["name"])
        if name not in read_shown() or name not in {host["name"] for host in await asyncio.to_thread(read_ssh_hosts)}:
            return JSONResponse({"error": f"""{name} is not switched on for this view, so it was not contacted."""}, status_code=409)
        return name

    async def set_shown(request: Request) -> JSONResponse:
        body = await read_body(request)
        if isinstance(body, JSONResponse):
            return body
        name, shown = str(body["name"]), body.get("shown")
        if not isinstance(shown, bool):
            return JSONResponse({"error": "`shown` must be true or false."}, status_code=400)
        listed = [host["name"] for host in await asyncio.to_thread(read_ssh_hosts)]
        if shown and name not in listed:
            return JSONResponse({"error": f"""The SSH config has no machine named {name}."""}, status_code=404)
        # A name that left the SSH config leaves the list with the next change, so it is not read again should the name come back.
        kept = [other for other in read_shown() if other != name and other in listed]
        try:
            FLEET_SHOWN_FILE.parent.mkdir(parents=True, exist_ok=True)
            FLEET_SHOWN_FILE.write_text(json.dumps([*kept, name] if shown else kept), encoding="utf-8")
        except OSError as error:
            return JSONResponse({"error": f"""The choice could not be saved in {FLEET_SHOWN_FILE}: {error}"""}, status_code=500)
        if not shown:
            answers.pop(name, None)
            forms.pop(name, None)
        return JSONResponse({"shown": [*kept, name] if shown else kept})

    # `pressed` says the person pressed this machine's own button. Without it an answer younger than `FLEET_KEPT_SECONDS` is given again,
    # and a machine behind a proxy command is not contacted at all: it gets its last answer back, or `press`.
    async def read(request: Request) -> JSONResponse:
        body = await read_body(request)
        if isinstance(body, JSONResponse):
            return body
        name = await shown_name(body)
        if isinstance(name, JSONResponse):
            return name
        pressed = body.get("pressed") is True
        asked_at = time.time()
        kept = answers.get(name)
        if not pressed and kept is not None and kept["read_at"] is not None and asked_at - kept["read_at"] < FLEET_KEPT_SECONDS:
            return JSONResponse(kept)
        ssh = find_ssh()
        if ssh is None:
            return JSONResponse(MachineAnswer(name=name, state="failed", said=NO_SSH, press_only=False, read_at=None, snapshot=None, ask_problems=[]))
        # Whether connecting runs a proxy command, the machine's own or one of a machine it is reached through. The machine switcher's
        # own answer is used, so both treat a machine alike: `ssh -G` resolves the settings and connects to nothing.
        press_only = (await asyncio.to_thread(read_host_route, ssh=ssh.program, environment=ssh.environment, name=name))["proxy_command"]
        if press_only and not pressed:
            waiting = MachineAnswer(name=name, state="press", said="", press_only=True, read_at=None, snapshot=None, ask_problems=[])
            return JSONResponse(waiting if kept is None else {**kept, "press_only": True})
        # One connection at a time for each machine: a second request waits for the first and takes its answer.
        async with locks.setdefault(name, asyncio.Lock()):
            newer = answers.get(name)
            if newer is not None and newer["read_at"] is not None and newer["read_at"] >= asked_at:
                return JSONResponse(newer)
            answer = await read_machine(ssh=ssh, name=name, press_only=press_only, forms=forms)
            answers[name] = answer
        return JSONResponse(answer)

    async def ask(request: Request) -> JSONResponse:
        body = await read_body(request)
        if isinstance(body, JSONResponse):
            return body
        name = await shown_name(body)
        if isinstance(name, JSONResponse):
            return name
        session, pane = body.get("session"), body.get("pane")
        kept = answers.get(name)
        if not isinstance(session, str) or not isinstance(pane, str) or kept is None or kept["snapshot"] is None:
            return JSONResponse({"error": f"""Read {name} first: an agent is asked by the session and pane of its last list."""}, status_code=409)
        ssh = find_ssh()
        if ssh is None:
            return JSONResponse({"error": NO_SSH}, status_code=502)
        result = await ask_agent(ssh=ssh, name=name, snapshot=kept["snapshot"], session=session, pane=pane, forms=forms, one_connection=kept["press_only"])
        match result:
            case AskProblem():
                return JSONResponse({"error": result.message}, status_code=result.status)
            case _:
                return JSONResponse({"answers": result, "asked_at": time.time()})

    return [
        Route("/api/agents/fleet", list_machines, methods=["GET"]),
        Route("/api/agents/fleet/shown", set_shown, methods=["POST"]),
        Route("/api/agents/fleet/read", read, methods=["POST"]),
        Route("/api/agents/fleet/ask", ask, methods=["POST"]),
    ]
