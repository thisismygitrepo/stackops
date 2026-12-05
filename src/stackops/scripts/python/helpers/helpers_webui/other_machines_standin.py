import asyncio
import json
import secrets
from collections.abc import Awaitable, Callable
from http import HTTPStatus

from stackops.scripts.python.helpers.helpers_webui.constants import TOKEN_COOKIE_PREFIX
from stackops.scripts.python.helpers.helpers_webui.other_machines_constants import STANDIN_HEAD_LIMIT_BYTES, STANDIN_READ_SECONDS
from stackops.scripts.python.helpers.helpers_webui.other_machines_links import LinkProblem, MachineLink, describe_link


def write_answer(writer: asyncio.StreamWriter, status: int, body: dict[str, object]) -> None:
    payload = json.dumps(body).encode()
    head = f"""HTTP/1.1 {status} {HTTPStatus(status).phrase}\r\nContent-Type: application/json\r\nContent-Length: {len(payload)}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"""
    writer.write(head.encode() + payload)


# While a connection is down, nothing listens on its tunnel port, and the tab that shows the other machine could only guess why. So this
# server answers there itself until SSH takes the port back. The tab is still signed in with the other web UI's token, which this server
# knows, and it asks the same address either way: what the connection is doing, and to make it again now. `press` makes it again.
# A live view of the page (a task's output) that asks to be connected is kept waiting and let go of when the connection is back. An answer
# at once would be one failed try for it, and it gives up after a few of those, well before a laptop has found its network again.
async def start_standin(link: MachineLink, press: Callable[[], Awaitable[LinkProblem | None]]) -> None:
    if link.standin is not None or link.session.link is None:
        return
    name = link.plan.name
    cookie_name = f"""{TOKEN_COOKIE_PREFIX}_{link.plan.remote_port}"""

    async def answer(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            head = (await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=STANDIN_READ_SECONDS)).decode("latin-1")
            request_line, *header_lines = head.split("\r\n")
            method, target, _version = request_line.split(" ", 2)
            headers = {key.strip().lower(): value.strip() for key, _, value in (line.partition(":") for line in header_lines) if key != ""}
            length = int(headers.get("content-length", "0"))
            if not 0 <= length <= STANDIN_HEAD_LIMIT_BYTES:
                raise ValueError("The request is too large.")
            await asyncio.wait_for(reader.readexactly(length), timeout=STANDIN_READ_SECONDS)
            cookies = {key.strip(): value.strip() for key, _, value in (part.partition("=") for part in headers.get("cookie", "").split(";"))}
            token = "" if link.session.link is None else link.session.link[1]
            path = target.partition("?")[0]
            if not secrets.compare_digest(cookies.get(cookie_name, "").encode(), token.encode()):
                write_answer(writer, 401, {"error": f"""This tab is not signed in to the web UI on {name}."""})
            elif headers.get("upgrade", "").lower() == "websocket":
                link.held.add(writer)
                try:
                    await reader.read()  # Ends when the tab gives up or the connection is back and `release_held` closes this.
                finally:
                    link.held.discard(writer)
            elif method == "GET" and path == "/api/other-machines/link":
                write_answer(writer, 200, {"role": "opener", **describe_link(link)})
            elif method == "POST" and path == "/api/other-machines/reconnect":
                # The same rule as the server's own pages: only a page of this address may ask for something to be done.
                if headers.get("origin") != f"""http://{headers.get("host", "")}""":
                    write_answer(writer, 403, {"error": "Cross-origin requests are not allowed."})
                elif link.terminal:
                    write_answer(writer, 409, {"error": f"""{name} asks a question at sign-in. Sign in again from {link.plan.opened_from["name"]}."""})
                else:
                    await press()
                    # A web UI that was started afresh has a new token. The tab is given the address that signs it in again.
                    fresh = link.session.link is not None and link.session.link[1] != token
                    address = f"""http://127.0.0.1:{link.plan.tunnel_port}/?token={link.session.link[1]}""" if fresh and link.session.link is not None else None
                    write_answer(writer, 200, {"role": "opener", **describe_link(link), "address": address})
            else:
                write_answer(writer, 503, {"error": f"""The connection to {name} is down. {link.reason}""".rstrip()})
            await writer.drain()
        except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, TimeoutError, ValueError, OSError):
            pass  # Not a request this can read, or a browser that went away: the connection is closed without an answer.
        finally:
            writer.close()

    try:
        link.standin = await asyncio.start_server(answer, host="127.0.0.1", port=link.plan.tunnel_port, limit=STANDIN_HEAD_LIMIT_BYTES)
    except OSError:
        pass  # Something else took the port in this moment. The tab then gets no answer and says so itself.


# Gives the port back, for SSH to listen on. Requests being answered are not waited for: the one asking for the connection is one of them,
# and the live views kept waiting stay as they are.
def stop_standin(link: MachineLink) -> None:
    if link.standin is not None:
        link.standin.close()
        link.standin = None
