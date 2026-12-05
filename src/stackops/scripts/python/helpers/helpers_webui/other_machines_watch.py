import asyncio
import socket
import time
import zlib

from stackops.scripts.python.helpers.helpers_webui.constants import (
    MACHINE_CONNECT_SECONDS,
    MACHINE_PORT_ATTEMPTS,
    MACHINE_PORT_SLOTS,
    MACHINE_REMOTE_PORT_BASE,
    MACHINE_SSH_OPTIONS,
    MACHINE_TUNNEL_PORT_BASE,
    PORT_PROBE_SECONDS,
)
from stackops.scripts.python.helpers.helpers_webui.other_machines_constants import KEPT_EXIT_STOPPED, KEPT_STOP_MARK, MACHINE_RETRY_DELAYS, RemoteForm
from stackops.scripts.python.helpers.helpers_webui.other_machines_hosts import read_host_route
from stackops.scripts.python.helpers.helpers_webui.other_machines_links import LinkProblem, MachineLink, find_ssh, read_last_words, release_held, settle_session
from stackops.scripts.python.helpers.helpers_webui.other_machines_marker import OpenedFrom
from stackops.scripts.python.helpers.helpers_webui.other_machines_plan import LinkPlan, ssh_arguments
from stackops.scripts.python.helpers.helpers_webui.other_machines_sessions import start_batch_session
from stackops.scripts.python.helpers.helpers_webui.other_machines_standin import start_standin, stop_standin


# The port pairs kept for a machine, found from its name, the first one first.
def port_pairs(name: str) -> list[tuple[int, int]]:
    slots = [(zlib.crc32(name.encode()) + attempt) % MACHINE_PORT_SLOTS for attempt in range(MACHINE_PORT_ATTEMPTS)]
    return [(MACHINE_TUNNEL_PORT_BASE + slot, MACHINE_REMOTE_PORT_BASE + slot) for slot in slots]


def port_in_use(port: int) -> bool:
    with socket.socket() as probe:
        probe.settimeout(PORT_PROBE_SECONDS)
        return probe.connect_ex(("127.0.0.1", port)) == 0


# One connection made without a terminal, on the plan's ports.
async def connect_plan(plan: LinkPlan) -> MachineLink | LinkProblem:
    found = find_ssh()
    if isinstance(found, LinkProblem):
        return found
    ssh, environment = found
    session = await start_batch_session(argv=[ssh, *ssh_arguments(plan=plan, options=MACHINE_SSH_OPTIONS)], environment=environment)
    return await settle_session(plan=plan, session=session, batch=True, seconds=MACHINE_CONNECT_SECONDS)


# Opens a machine that is not open yet, without a terminal. `forms` and `ports` are what earlier tries taught this server about a machine:
# that it runs Windows, and the port a web UI already running there has. Each is learned once and then a try is made again with it.
async def open_link(
    links: dict[str, MachineLink], forms: dict[str, RemoteForm], ports: dict[str, int], name: str, opened_from: OpenedFrom
) -> MachineLink | LinkProblem:
    found = find_ssh()
    if isinstance(found, LinkProblem):
        return found
    ssh, environment = found
    route = await asyncio.to_thread(read_host_route, ssh=ssh, environment=environment, name=name)
    problem = LinkProblem(reason="port_taken", message=f"""None of the {MACHINE_PORT_ATTEMPTS} ports kept for {name} on this machine is free.""", port=None)
    for tunnel_port, remote_port in port_pairs(name):
        if port_in_use(tunnel_port):
            continue
        while True:
            plan = LinkPlan(name=name, tunnel_port=tunnel_port, remote_port=ports.get(name, remote_port), form=forms.get(name, "unix"), opened_from=opened_from, again=False)
            result = await connect_plan(plan)
            match result:
                case LinkProblem(reason="windows") if forms.get(name) != "windows":
                    forms[name] = "windows"
                case LinkProblem(reason="other_port", port=int() as port) if ports.get(name) != port:
                    ports[name] = port
                case _:
                    break
        match result:
            case MachineLink():
                # A connection through a command of the person's own is only ever made on a press of a button.
                result.automatic = not route["proxy_command"]
                links[name] = result
                follow(links=links, link=result)
                return result
            case LinkProblem(reason="port_taken"):
                ports.pop(name, None)
                problem = result
            case LinkProblem():
                return result
    return problem


# Makes a connection that ended again, on the ports it had, so the tab that shows the machine carries on at the same address.
async def reopen_link(link: MachineLink) -> LinkProblem | None:
    result = await connect_plan(link.plan)
    match result:
        case MachineLink():
            link.session, link.there = result.session, result.there
            link.state, link.reason, link.attempt, link.next_try_at = "connected", "", 0, None
            release_held(link)
            return None
        case LinkProblem():
            return result


# The button: makes the connection again now, whatever this server was doing about it.
async def press_reconnect(links: dict[str, MachineLink], link: MachineLink) -> LinkProblem | None:
    async with link.busy:
        if link.state == "connected":
            return None
        if link.follower is not None:
            link.follower.cancel()
            await asyncio.gather(link.follower, return_exceptions=True)
        stop_standin(link)
        link.state, link.attempt, link.next_try_at = "reconnecting", 0, None
        problem = await reopen_link(link)
        if problem is None:
            follow(links=links, link=link)
            return None
        link.state, link.reason = "lost", problem.message

        async def press() -> LinkProblem | None:
            return await press_reconnect(links=links, link=link)

        await start_standin(link=link, press=press)
        return problem


# Waits for the connection to end and says why. One the person ended is forgotten. A web UI that stopped on the other machine is not started
# again unasked. A connection that dropped is made again by this server, a few spaced tries, where it may: the person opened it from this
# server, it needed no answer at sign-in, and nothing on its way is a command of the person's own. Past that, the button is what is left.
async def follow_link(links: dict[str, MachineLink], link: MachineLink) -> None:
    name = link.plan.name

    async def press() -> LinkProblem | None:
        return await press_reconnect(links=links, link=link)

    while True:
        await link.session.ended.wait()
        said = read_last_words(link.session.output)
        if link.session.gone or link.session.exit_code == KEPT_EXIT_STOPPED:
            link.state, link.reason = "stopped", f"""The web UI on {name} stopped: {said.partition(KEPT_STOP_MARK)[2] or said}"""
            await start_standin(link=link, press=press)
            return
        if link.session.by_person:
            if links.get(name) is link:
                del links[name]
            return
        dropped = f"""The connection to {name} dropped. {said}""".rstrip()
        if not link.automatic:
            why = "It asks a question at sign-in" if link.terminal else "It is reached through a command from your SSH settings"
            link.state, link.reason = "lost", f"""{dropped} {why}, so it is not made again without you."""
            await start_standin(link=link, press=press)
            return
        problem: LinkProblem | None = None
        tries = 0
        for delay in MACHINE_RETRY_DELAYS:
            tries += 1
            link.state, link.reason, link.attempt, link.next_try_at = "reconnecting", dropped, tries, time.time() + delay
            await start_standin(link=link, press=press)
            await asyncio.sleep(delay)
            stop_standin(link)
            link.next_try_at = None
            problem = await reopen_link(link)
            # Only a connection that SSH could not make is worth another try. Anything else needs the person.
            if problem is None or problem.reason != "failed":
                break
        if problem is not None:
            link.state, link.reason = "lost", f"""{dropped} Connecting again was tried {tries} {"time" if tries == 1 else "times"} and did not work. {problem.message}"""
            await start_standin(link=link, press=press)
            return


def follow(links: dict[str, MachineLink], link: MachineLink) -> None:
    link.follower = asyncio.create_task(follow_link(links=links, link=link))
