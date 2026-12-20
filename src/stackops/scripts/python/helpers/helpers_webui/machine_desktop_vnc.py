import asyncio

from starlette.websockets import WebSocket, WebSocketDisconnect

from stackops.scripts.python.helpers.helpers_webui.machine_desktop_constants import (
    VNC_BRIDGE_CHUNK_BYTES,
    VNC_CONNECT_TIMEOUT_SECONDS,
    VNC_LOOPBACK_HOST,
    VNC_PORT_MAX,
    VNC_PORT_MIN,
    VNC_SUBPROTOCOL,
)


def parse_vnc_port(raw: str) -> int | None:
    if not raw.isdigit():
        return None
    port = int(raw)
    return port if VNC_PORT_MIN <= port <= VNC_PORT_MAX else None


def _requested_subprotocol(websocket: WebSocket) -> str | None:
    header = websocket.headers.get("sec-websocket-protocol", "")
    offered = [part.strip() for part in header.split(",") if part.strip() != ""]
    return VNC_SUBPROTOCOL if VNC_SUBPROTOCOL in offered else None


async def _ws_to_tcp(websocket: WebSocket, writer: asyncio.StreamWriter) -> None:
    try:
        while True:
            message = await websocket.receive()
            kind = message.get("type")
            if kind == "websocket.disconnect":
                return
            payload = message.get("bytes")
            if isinstance(payload, bytes) and payload != b"":
                writer.write(payload)
                await writer.drain()
    except (WebSocketDisconnect, ConnectionError, OSError):
        pass


async def _tcp_to_ws(websocket: WebSocket, reader: asyncio.StreamReader) -> None:
    try:
        while True:
            chunk = await reader.read(VNC_BRIDGE_CHUNK_BYTES)
            if chunk == b"":
                return
            await websocket.send_bytes(chunk)
    except (WebSocketDisconnect, ConnectionError, OSError):
        pass


async def relay_vnc_socket(websocket: WebSocket, port: int) -> None:
    try:
        reader, writer = await asyncio.wait_for(
            asyncio.open_connection(VNC_LOOPBACK_HOST, port),
            timeout=VNC_CONNECT_TIMEOUT_SECONDS,
        )
    except (OSError, TimeoutError):
        await websocket.close(code=1013)
        return

    subprotocol = _requested_subprotocol(websocket=websocket)
    await websocket.accept(subprotocol=subprotocol)
    from_browser = asyncio.create_task(_ws_to_tcp(websocket=websocket, writer=writer))
    from_vnc = asyncio.create_task(_tcp_to_ws(websocket=websocket, reader=reader))
    try:
        _done, pending = await asyncio.wait({from_browser, from_vnc}, return_when=asyncio.FIRST_COMPLETED)
        for task in pending:
            task.cancel()
        await asyncio.gather(*pending, return_exceptions=True)
    finally:
        writer.close()
        try:
            await writer.wait_closed()
        except OSError:
            pass
        try:
            await websocket.close(code=1000)
        except (RuntimeError, WebSocketDisconnect):
            pass
