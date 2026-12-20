import asyncio
from typing import Final

from starlette.websockets import WebSocket, WebSocketDisconnect
from websockets.asyncio.client import ClientConnection, connect
from websockets.exceptions import ConnectionClosed, InvalidHandshake, InvalidStatus, InvalidURI
from websockets.typing import Origin, Subprotocol

from stackops.scripts.python.helpers.helpers_webui.constants import MACHINE_PROXY_CONNECT_SECONDS, SCROLLBACK_LIMIT_BYTES, TOKEN_COOKIE_PREFIX
from stackops.scripts.python.helpers.helpers_webui.other_machines_links import MachineLink

# Close codes that RFC 6455 permits an endpoint to send in a Close frame (1005, 1006, 1015 are wire-forbidden).
SENDABLE_STANDARD_CLOSE_CODES: Final[frozenset[int]] = frozenset({1000, 1001, 1002, 1003, 1007, 1008, 1009, 1010, 1011, 1012, 1013, 1014})
WS_MAX_MESSAGE_BYTES: Final[int] = SCROLLBACK_LIMIT_BYTES + 1024 * 1024


def _safe_close_code(code: int | None) -> int:
    if code is not None and (code in SENDABLE_STANDARD_CLOSE_CODES or 4000 <= code <= 4999):
        return code
    return 1001


async def _browser_to_upstream(browser: WebSocket, upstream: ClientConnection) -> None:
    try:
        while True:
            message = await browser.receive()
            kind = message.get("type")
            if kind == "websocket.disconnect":
                await upstream.close(code=_safe_close_code(message.get("code")))
                return
            text = message.get("text")
            if isinstance(text, str):
                await upstream.send(text)
            else:
                payload = message.get("bytes")
                if isinstance(payload, bytes):
                    await upstream.send(payload)
    except (WebSocketDisconnect, ConnectionClosed):
        pass


async def _upstream_to_browser(browser: WebSocket, upstream: ClientConnection) -> None:
    try:
        async for frame in upstream:
            if isinstance(frame, bytes):
                await browser.send_bytes(frame)
            else:
                await browser.send_text(frame)
    except (WebSocketDisconnect, ConnectionClosed):
        pass


# Joins the browser's WebSocket on this server to the remote machine's WebSocket through the local loopback SSH tunnel.
# The remote access cookie is added server-side and never sent to the browser.
async def relay_proxied_socket(browser: WebSocket, link: MachineLink, subpath: str, query: str) -> None:
    assert link.session.link is not None
    tunnel_port = link.plan.tunnel_port
    remote_port = link.plan.remote_port
    token = link.session.link[1]
    target = f"""ws://127.0.0.1:{tunnel_port}/ws/{subpath}{f"?{query}" if query != "" else ""}"""
    headers = [("cookie", f"""{TOKEN_COOKIE_PREFIX}_{remote_port}={token}""")]
    offered_header = browser.headers.get("sec-websocket-protocol", "")
    offered_protocols = [Subprotocol(part.strip()) for part in offered_header.split(",") if part.strip() != ""]
    try:
        upstream = await connect(
            target,
            origin=Origin(f"""http://127.0.0.1:{tunnel_port}"""),
            additional_headers=headers,
            subprotocols=offered_protocols or None,
            proxy=None,
            open_timeout=MACHINE_PROXY_CONNECT_SECONDS,
            max_size=WS_MAX_MESSAGE_BYTES,
        )
    except (OSError, TimeoutError, InvalidHandshake, InvalidStatus, InvalidURI):
        await browser.close(code=1013)
        return
    await browser.accept(subprotocol=upstream.subprotocol)
    from_browser = asyncio.create_task(_browser_to_upstream(browser=browser, upstream=upstream))
    from_upstream = asyncio.create_task(_upstream_to_browser(browser=browser, upstream=upstream))
    try:
        _done, pending = await asyncio.wait({from_browser, from_upstream}, return_when=asyncio.FIRST_COMPLETED)
        for task in pending:
            task.cancel()
        await asyncio.gather(*pending, return_exceptions=True)
    finally:
        close_code = _safe_close_code(upstream.close_code)
        await upstream.close()
        try:
            await browser.close(code=close_code)
        except (RuntimeError, WebSocketDisconnect):
            pass
