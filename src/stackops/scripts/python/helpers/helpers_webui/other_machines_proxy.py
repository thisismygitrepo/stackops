import re
from collections.abc import AsyncIterator
from typing import Final

import httpx
from starlette.requests import ClientDisconnect, Request
from starlette.responses import HTMLResponse, JSONResponse, RedirectResponse, Response, StreamingResponse
from starlette.routing import BaseRoute, Route, WebSocketRoute
from starlette.websockets import WebSocket

from stackops.scripts.python.helpers.helpers_webui.constants import (
    MACHINE_PROXY_CONNECT_SECONDS,
    MACHINE_PROXY_POOL_SECONDS,
    MACHINE_PROXY_PREFIX,
    REPORT_NAME_PATTERN,
)
from stackops.scripts.python.helpers.helpers_webui.other_machines_constants import MACHINE_RETRY_DELAYS
from stackops.scripts.python.helpers.helpers_webui.other_machines_links import MachineLink, describe_link
from stackops.scripts.python.helpers.helpers_webui.other_machines_marker import MachineSummary
from stackops.scripts.python.helpers.helpers_webui.other_machines_proxy_rules import (
    build_upstream_headers,
    filter_response_headers,
    is_api_media_type_allowed,
    is_report_media_type_allowed,
    is_valid_machine_name,
    render_disconnected_page,
    sanitize_subpath,
)
from stackops.scripts.python.helpers.helpers_webui.other_machines_proxy_ws import relay_proxied_socket
from stackops.scripts.python.helpers.helpers_webui.other_machines_watch import press_reconnect
from stackops.scripts.python.helpers.helpers_webui.pages import APP_PAGE, DEVELOPER_PAGE

ANY_HTTP_METHOD: Final[list[str]] = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
NO_BODY_STATUSES: Final[frozenset[int]] = frozenset({204, 304})
REPORT_FILE_PATTERN: Final[re.Pattern[str]] = re.compile(REPORT_NAME_PATTERN)


def create_proxy_client() -> httpx.AsyncClient:
    # `trust_env=False`: never send loopback tunnel requests through a system HTTP proxy.
    return httpx.AsyncClient(
        timeout=httpx.Timeout(None, connect=MACHINE_PROXY_CONNECT_SECONDS, pool=MACHINE_PROXY_POOL_SECONDS),
        follow_redirects=False,
        trust_env=False,
    )


def _disconnected_link_view(name: str, here_name: str) -> dict[str, object]:
    return {
        "role": "opener",
        "state": "lost",
        "reason": f"""{name} is not connected on {here_name}. Open it again from {here_name}.""",
        "attempt": 0,
        "tries": len(MACHINE_RETRY_DELAYS),
        "retry_in": None,
        "terminal": False,
    }


def _stream_upstream(upstream: httpx.Response, raw_headers: list[tuple[bytes, bytes]], head_only: bool) -> Response:
    if head_only or upstream.status_code in NO_BODY_STATUSES:
        response = Response(status_code=upstream.status_code)
        response.raw_headers = raw_headers
        return response

    async def body() -> AsyncIterator[bytes]:
        try:
            async for chunk in upstream.aiter_raw():
                yield chunk
        finally:
            await upstream.aclose()

    streamed = StreamingResponse(body(), status_code=upstream.status_code)
    streamed.raw_headers = raw_headers
    return streamed


async def _forward_http(request: Request, client: httpx.AsyncClient, link: MachineLink, upstream_path: str, report_mode: bool) -> Response:
    assert link.session.link is not None
    tunnel_port = link.plan.tunnel_port
    remote_port = link.plan.remote_port
    token = link.session.link[1]
    query = request.url.query
    url = f"""http://127.0.0.1:{tunnel_port}{upstream_path}{f"?{query}" if query != "" else ""}"""
    headers = build_upstream_headers(
        incoming=request.headers.items(),
        tunnel_port=tunnel_port,
        remote_port=remote_port,
        token=token,
        include_origin="origin" in request.headers or request.method not in ("GET", "HEAD"),
    )
    has_body = "content-length" in request.headers or "transfer-encoding" in request.headers
    outgoing = client.build_request(method=request.method, url=url, headers=headers, content=request.stream() if has_body else None)
    try:
        upstream = await client.send(outgoing, stream=True)
    except ClientDisconnect:
        return Response(status_code=400)
    except httpx.TimeoutException:
        return JSONResponse({"error": f"""{link.plan.name} did not answer in time."""}, status_code=504)
    except httpx.HTTPError:
        return JSONResponse({"error": f"""The connection to {link.plan.name} is down. {link.reason}""".rstrip()}, status_code=502)

    content_type = upstream.headers.get("content-type", "")
    allowed = is_report_media_type_allowed(content_type) if report_mode else is_api_media_type_allowed(content_type)
    if not allowed:
        await upstream.aclose()
        return JSONResponse({"error": f"""Refused an unexpected response type from {link.plan.name}."""}, status_code=502)

    raw_headers = filter_response_headers(upstream.headers.multi_items())
    head_only = request.method == "HEAD" or upstream.status_code in NO_BODY_STATUSES
    if head_only:
        await upstream.aclose()
    return _stream_upstream(upstream=upstream, raw_headers=raw_headers, head_only=head_only)


# Same-origin data-only proxy for other machines opened over SSH. The HTML/JS/CSS shell is always served from this server so remote code never
# runs in this origin; only `/api/*`, `/ws/*`, and sandboxed `/reports/*` cross the loopback SSH tunnel, with the remote token kept server-side.
def proxy_routes(links: dict[str, MachineLink], here: MachineSummary, client: httpx.AsyncClient) -> list[BaseRoute]:
    prefix = MACHINE_PROXY_PREFIX

    async def redirect_root(request: Request) -> Response:
        name: str = request.path_params["name"]
        if not is_valid_machine_name(name):
            return Response(status_code=404)
        return RedirectResponse(f"""{prefix}/{name}/""", status_code=307)

    async def machine_page(request: Request, page_html: str) -> Response:
        name: str = request.path_params["name"]
        if not is_valid_machine_name(name):
            return Response(status_code=404)
        if name not in links:
            return HTMLResponse(render_disconnected_page(machine=name, here_name=here["name"]), status_code=503)
        return HTMLResponse(page_html)

    async def machine_app(request: Request) -> Response:
        return await machine_page(request=request, page_html=APP_PAGE)

    async def machine_dev(request: Request) -> Response:
        return await machine_page(request=request, page_html=DEVELOPER_PAGE)

    async def link_status(request: Request) -> Response:
        name: str = request.path_params["name"]
        if not is_valid_machine_name(name):
            return Response(status_code=404)
        link = links.get(name)
        if link is None:
            return JSONResponse(_disconnected_link_view(name=name, here_name=here["name"]))
        if link.state != "connected" or link.session.link is None:
            return JSONResponse({"role": "opener", **describe_link(link)})
        tunnel_port, remote_port, token = link.plan.tunnel_port, link.plan.remote_port, link.session.link[1]
        headers = build_upstream_headers(incoming=request.headers.items(), tunnel_port=tunnel_port, remote_port=remote_port, token=token, include_origin=False)
        try:
            upstream = await client.get(f"""http://127.0.0.1:{tunnel_port}/api/other-machines/link""", headers=headers)
        except httpx.HTTPError:
            return JSONResponse({"role": "opener", **describe_link(link)})
        if upstream.status_code == 401:
            return JSONResponse({"error": f"""This tab is not signed in to the web UI on {name}."""}, status_code=401)
        if upstream.status_code == 200 and is_api_media_type_allowed(upstream.headers.get("content-type", "")):
            answer = Response(content=upstream.content, status_code=200)
            answer.raw_headers = filter_response_headers(upstream.headers.multi_items())
            return answer
        return JSONResponse({"role": "opener", **describe_link(link)})

    async def reconnect_machine(request: Request) -> Response:
        name: str = request.path_params["name"]
        if not is_valid_machine_name(name):
            return Response(status_code=404)
        link = links.get(name)
        if link is None:
            return JSONResponse({"error": f"""{name} is not connected on {here["name"]}. Open it again from {here["name"]}."""}, status_code=409)
        if link.terminal:
            return JSONResponse({"error": f"""{name} asks a question at sign-in. Sign in again from {here["name"]}."""}, status_code=409)
        await press_reconnect(links=links, link=link)
        return JSONResponse({"role": "opener", **describe_link(link)})

    async def proxy_api(request: Request) -> Response:
        name: str = request.path_params["name"]
        subpath = sanitize_subpath(request.path_params["rest"])
        if not is_valid_machine_name(name) or subpath is None:
            return Response(status_code=404)
        link = links.get(name)
        if link is None:
            return JSONResponse({"error": f"""{name} is not connected on {here["name"]}."""}, status_code=503)
        if link.state != "connected" or link.session.link is None:
            return JSONResponse({"error": f"""The connection to {name} is down. {link.reason}""".rstrip()}, status_code=503)
        return await _forward_http(request=request, client=client, link=link, upstream_path=f"""/api/{subpath}""", report_mode=False)

    async def proxy_report(request: Request) -> Response:
        name: str = request.path_params["name"]
        report_name: str = request.path_params["report"]
        if not is_valid_machine_name(name) or REPORT_FILE_PATTERN.fullmatch(report_name) is None:
            return Response(status_code=404)
        link = links.get(name)
        if link is None or link.state != "connected" or link.session.link is None:
            return Response(status_code=503)
        return await _forward_http(request=request, client=client, link=link, upstream_path=f"""/reports/{report_name}""", report_mode=True)

    async def proxy_socket(websocket: WebSocket) -> None:
        name: str = websocket.path_params["name"]
        subpath = sanitize_subpath(websocket.path_params["rest"])
        if not is_valid_machine_name(name) or subpath is None:
            await websocket.close(code=1008)
            return
        link = links.get(name)
        if link is None:
            await websocket.close(code=1013)
            return
        # Hold live views (task consoles) while the server is reconnecting so they do not burn through their retries while SSH comes back.
        if link.state == "reconnecting" and subpath != "other-machines/presence":
            await link.reconnect_settled.wait()
            link = links.get(name)
        if link is None or link.state != "connected" or link.session.link is None:
            await websocket.close(code=1013)
            return
        await relay_proxied_socket(browser=websocket, link=link, subpath=subpath, query=websocket.url.query)

    return [
        Route(f"""{prefix}/{{name}}""", redirect_root, methods=["GET", "HEAD"]),
        Route(f"""{prefix}/{{name}}/""", machine_app, methods=["GET", "HEAD"]),
        Route(f"""{prefix}/{{name}}/dev""", machine_dev, methods=["GET", "HEAD"]),
        Route(f"""{prefix}/{{name}}/api/other-machines/link""", link_status, methods=["GET"]),
        Route(f"""{prefix}/{{name}}/api/other-machines/reconnect""", reconnect_machine, methods=["POST"]),
        Route(f"""{prefix}/{{name}}/api/{{rest:path}}""", proxy_api, methods=ANY_HTTP_METHOD),
        Route(f"""{prefix}/{{name}}/reports/{{report}}""", proxy_report, methods=["GET", "HEAD"]),
        WebSocketRoute(f"""{prefix}/{{name}}/ws/{{rest:path}}""", proxy_socket),
    ]
