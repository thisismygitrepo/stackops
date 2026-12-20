import asyncio
import socket
import threading
import time
from collections.abc import AsyncGenerator, Generator
from contextlib import asynccontextmanager

import pytest
import uvicorn
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, Response
from starlette.routing import Route, WebSocketRoute
from starlette.testclient import TestClient
from starlette.websockets import WebSocket, WebSocketDisconnect

from stackops.scripts.python.helpers.helpers_webui.access_guard import guard_access
from stackops.scripts.python.helpers.helpers_webui.constants import (
    PROXIED_API_CONTENT_SECURITY_POLICY,
    REPORT_CONTENT_SECURITY_POLICY,
    TOKEN_COOKIE_PREFIX,
)
from stackops.scripts.python.helpers.helpers_webui.other_machines_links import MachineLink
from stackops.scripts.python.helpers.helpers_webui.other_machines_marker import MachineSummary
from stackops.scripts.python.helpers.helpers_webui.other_machines_plan import LinkPlan
from stackops.scripts.python.helpers.helpers_webui.other_machines_proxy import create_proxy_client, proxy_routes
from stackops.scripts.python.helpers.helpers_webui.other_machines_proxy_rules import (
    build_upstream_headers,
    filter_response_headers,
    is_api_media_type_allowed,
    is_report_media_type_allowed,
    sanitize_subpath,
)
from stackops.scripts.python.helpers.helpers_webui.other_machines_requests import closed_for, link_address, opener_for
from stackops.scripts.python.helpers.helpers_webui.other_machines_sessions import SshSession
from stackops.scripts.python.helpers.helpers_webui.pages import APP_PAGE

OPENER_TOKEN = "opener-secret-token"
OPENER_COOKIE = f"""{TOKEN_COOKIE_PREFIX}_8420"""
REMOTE_TOKEN = "remote-secret-token"


def _free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


def _make_remote_app(remote_port: int) -> Starlette:
    async def link_state(_request: Request) -> JSONResponse:
        return JSONResponse({"role": "there", "state": "connected"})

    async def echo(request: Request) -> JSONResponse:
        body = (await request.body()).decode("utf-8", errors="replace")
        response = JSONResponse(
            {
                "method": request.method,
                "query": request.url.query,
                "body": body,
                "cookie": request.headers.get("cookie", ""),
                "origin": request.headers.get("origin", ""),
                "cf": request.headers.get("cf-access-jwt-assertion", ""),
                "ts": request.headers.get("tailscale-user-login", ""),
                "auth": request.headers.get("authorization", ""),
            }
        )
        # Attempt to set a cookie and redirect: opener must strip both.
        response.set_cookie("evil_cookie", "pwned")
        response.headers["Location"] = "https://evil.example/"
        response.headers["Access-Control-Allow-Origin"] = "*"
        return response

    async def evil_html(_request: Request) -> HTMLResponse:
        return HTMLResponse("<script>fetch('/api/runs')</script>")

    async def evil_svg(_request: Request) -> Response:
        return Response("<svg onload='alert(1)'/>", media_type="image/svg+xml")

    async def evil_js(_request: Request) -> Response:
        return Response("alert(1)", media_type="application/javascript")

    async def report(_request: Request) -> Response:
        # Upstream tries to send a permissive CSP; opener must overwrite it with REPORT_CONTENT_SECURITY_POLICY.
        return HTMLResponse("<h1>Report</h1>", headers={"Content-Security-Policy": "default-src * 'unsafe-inline'"})

    async def ws_run(websocket: WebSocket) -> None:
        if websocket.path_params["run_id"] == "missing":
            await websocket.close(code=4404)
            return
        await websocket.accept()
        await websocket.send_bytes(b"hello-bytes")
        try:
            first = await websocket.receive_text()
            await websocket.send_text(f"""echo:{first}""")
            second = await websocket.receive_bytes()
            await websocket.send_bytes(b"bin:" + second)
        except WebSocketDisconnect:
            pass
        await websocket.close(code=1000)

    async def ws_vnc(websocket: WebSocket) -> None:
        offered = websocket.headers.get("sec-websocket-protocol", "")
        subprotocol = "binary" if "binary" in [part.strip() for part in offered.split(",")] else None
        await websocket.accept(subprotocol=subprotocol)
        await websocket.send_bytes(b"RFB 003.008\n")
        await websocket.close(code=1000)

    return Starlette(
        routes=[
            Route("/api/other-machines/link", link_state, methods=["GET"]),
            Route("/api/echo", echo, methods=["GET", "POST", "PUT"]),
            Route("/api/evil-html", evil_html, methods=["GET"]),
            Route("/api/evil-svg", evil_svg, methods=["GET"]),
            Route("/api/evil-js", evil_js, methods=["GET"]),
            Route("/reports/demo.html", report, methods=["GET"]),
            WebSocketRoute("/ws/runs/{run_id}", ws_run),
            WebSocketRoute("/ws/machine/desktop/vnc", ws_vnc),
        ]
    )


@pytest.fixture
def remote_server() -> Generator[tuple[int, str]]:
    port = _free_port()
    remote_app = guard_access(app=_make_remote_app(remote_port=port), token=REMOTE_TOKEN, cookie_name=f"""{TOKEN_COOKIE_PREFIX}_{port}""")
    config = uvicorn.Config(remote_app, host="127.0.0.1", port=port, log_level="error", access_log=False, ws="websockets-sansio")
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.monotonic() + 10.0
    while not server.started and time.monotonic() < deadline:
        time.sleep(0.05)
    assert server.started
    try:
        yield port, REMOTE_TOKEN
    finally:
        server.should_exit = True
        thread.join(timeout=5.0)


def _make_link(name: str, port: int, token: str) -> MachineLink:
    here: MachineSummary = {"name": "mf-s1", "user": "alex", "platform": "Linux"}
    plan = LinkPlan(name=name, tunnel_port=port, remote_port=port, form="unix", opened_from=opener_for(here=here, name=name), again=False)
    session = SshSession(
        output=bytearray(),
        link=(port, token),
        link_seen=asyncio.Event(),
        ended=asyncio.Event(),
        exit_code=None,
        by_person=False,
        gone=False,
        stop=lambda: None,
        pump=None,
    )
    settled = asyncio.Event()
    settled.set()
    return MachineLink(
        plan=plan,
        there={"name": name, "user": "alex", "platform": "Linux"},
        session=session,
        terminal=False,
        automatic=True,
        state="connected",
        reason="",
        attempt=0,
        next_try_at=None,
        follower=None,
        reconnect_settled=settled,
        busy=asyncio.Lock(),
    )


def test_proxy_rules_sanitize_and_strip_headers() -> None:
    assert sanitize_subpath("bootstrap") == "bootstrap"
    assert sanitize_subpath("runs/abc/stop") == "runs/abc/stop"
    for bad in ("", "/etc/passwd", "../secret", "a/../b", "a/%2e%2e/b", "%2e%2e%2fsecret", "a\\b", "a\x00b", "a//b", "."):
        assert sanitize_subpath(bad) is None

    forwarded = dict(
        build_upstream_headers(
            incoming=[
                ("host", "mf-s1.taile712c0.ts.net:8420"),
                ("cookie", f"""{OPENER_COOKIE}={OPENER_TOKEN}; CF_Authorization=secret"""),
                ("origin", "https://mf-s1.taile712c0.ts.net:8420"),
                ("referer", "https://mf-s1.taile712c0.ts.net:8420/m/devbox/"),
                ("authorization", "Bearer topsecret"),
                ("cf-access-jwt-assertion", "jwt-value"),
                ("tailscale-user-login", "alex@example.com"),
                ("x-forwarded-for", "100.64.0.1"),
                ("content-type", "application/json"),
            ],
            tunnel_port=28706,
            remote_port=29706,
            token="remote-tok",
            include_origin=True,
        )
    )
    assert forwarded["cookie"] == f"""{TOKEN_COOKIE_PREFIX}_29706=remote-tok"""
    assert forwarded["origin"] == "http://127.0.0.1:28706"
    assert forwarded["content-type"] == "application/json"
    for forbidden in ("host", "referer", "authorization", "cf-access-jwt-assertion", "tailscale-user-login", "x-forwarded-for"):
        assert forbidden not in forwarded

    response_headers = dict(
        filter_response_headers(
            [
                ("Content-Type", "application/json"),
                ("Set-Cookie", "evil=1"),
                ("Location", "https://evil.example/"),
                ("Content-Security-Policy", "default-src *"),
                ("Access-Control-Allow-Origin", "*"),
                ("Connection", "keep-alive"),
            ]
        )
    )
    assert response_headers == {b"content-type": b"application/json"}

    assert is_api_media_type_allowed("application/json; charset=utf-8")
    assert is_api_media_type_allowed("image/png")
    assert is_api_media_type_allowed("application/pdf")
    for blocked in ("text/html", "text/html; charset=utf-8", "application/xhtml+xml", "image/svg+xml", "text/javascript", "application/javascript"):
        assert not is_api_media_type_allowed(blocked)
    assert is_report_media_type_allowed("text/html; charset=utf-8")
    assert not is_report_media_type_allowed("application/javascript")


def test_closed_for_allows_network_and_blocks_second_hop() -> None:
    here: MachineSummary = {"name": "mf-s1", "user": "alex", "platform": "Linux"}
    assert closed_for(here=here, opened_from=None) is None
    assert closed_for(here=here, opened_from=opener_for(here=here, name="devbox")) is not None


def test_end_to_end_proxy_http_websocket_and_security(remote_server: tuple[int, str]) -> None:
    remote_port, remote_token = remote_server
    here: MachineSummary = {"name": "mf-s1", "user": "alex", "platform": "Linux"}
    link = _make_link(name="devbox", port=remote_port, token=remote_token)
    links: dict[str, MachineLink] = {"devbox": link}
    assert link_address(link) == "/m/devbox/"

    proxy_client = create_proxy_client()

    @asynccontextmanager
    async def lifespan(_app: Starlette) -> AsyncGenerator[None]:
        yield
        await proxy_client.aclose()

    app = guard_access(app=Starlette(routes=proxy_routes(links=links, here=here, client=proxy_client), lifespan=lifespan), token=OPENER_TOKEN, cookie_name=OPENER_COOKIE)

    with TestClient(app, client=("127.0.0.1", 50000)) as client:
        # Unauthenticated requests are blocked before reaching the proxy.
        assert client.get("/m/devbox/").status_code == 401
        assert client.get("/m/devbox/api/echo").status_code == 401

        client.cookies.set(OPENER_COOKIE, OPENER_TOKEN)

        # Canonical redirect and locally served shell.
        redirect = client.get("/m/devbox", follow_redirects=False)
        assert redirect.status_code == 307
        assert redirect.headers["location"] == "/m/devbox/"

        shell = client.get("/m/devbox/")
        assert shell.status_code == 200
        assert shell.text == APP_PAGE
        assert remote_token not in shell.text

        # Proxied POST over simulated HTTPS proxy: opener cookie & edge headers never reach remote; remote Set-Cookie/Location stripped.
        headers = {
            "host": "mf-s1.taile712c0.ts.net:8420",
            "x-forwarded-proto": "https",
            "origin": "https://mf-s1.taile712c0.ts.net:8420",
            "cf-access-jwt-assertion": "sensitive-jwt",
            "tailscale-user-login": "alex@example.com",
            "authorization": "Bearer secret",
        }
        echoed = client.post("/m/devbox/api/echo?k=1", content="hello", headers=headers)
        assert echoed.status_code == 200
        assert echoed.headers["content-security-policy"] == PROXIED_API_CONTENT_SECURITY_POLICY
        assert "set-cookie" not in echoed.headers
        assert "location" not in echoed.headers
        assert "access-control-allow-origin" not in echoed.headers
        payload = echoed.json()
        assert payload["method"] == "POST"
        assert payload["query"] == "k=1"
        assert payload["body"] == "hello"
        assert payload["cookie"] == f"""{TOKEN_COOKIE_PREFIX}_{remote_port}={remote_token}"""
        assert OPENER_TOKEN not in payload["cookie"]
        assert payload["origin"] == f"""http://127.0.0.1:{remote_port}"""
        assert payload["cf"] == ""
        assert payload["ts"] == ""
        assert payload["auth"] == ""

        # Compromised remote returning active document types on /api/* is blocked.
        for path in ("/m/devbox/api/evil-html", "/m/devbox/api/evil-svg", "/m/devbox/api/evil-js"):
            blocked = client.get(path)
            assert blocked.status_code == 502
            assert "<script>" not in blocked.text

        # Path traversal is blocked before reaching upstream.
        assert client.get("/m/devbox/api/..%2fsecret").status_code == 404
        assert client.get("/m/devbox/reports/..%2fsecret.html").status_code == 404

        # Reports are proxied with strict opaque-origin sandbox CSP overwriting upstream CSP.
        report = client.get("/m/devbox/reports/demo.html")
        assert report.status_code == 200
        assert report.text == "<h1>Report</h1>"
        assert report.headers["content-security-policy"] == REPORT_CONTENT_SECURITY_POLICY
        assert "allow-same-origin" not in report.headers["content-security-policy"]

        # Link status proxies to upstream when connected, answers in-process when reconnecting/disconnected.
        assert client.get("/m/devbox/api/other-machines/link").json() == {"role": "there", "state": "connected"}

        link.state = "reconnecting"
        link.reason = "Dropped."
        reconnecting = client.get("/m/devbox/api/other-machines/link").json()
        assert reconnecting["role"] == "opener"
        assert reconnecting["state"] == "reconnecting"
        assert client.get("/m/devbox/api/echo").status_code == 503
        link.state = "connected"
        link.reason = ""

        # WebSocket relay (binary + text) over simulated HTTPS proxy origin.
        ws_headers = {"host": "mf-s1.taile712c0.ts.net:8420", "x-forwarded-proto": "https", "origin": "https://mf-s1.taile712c0.ts.net:8420"}
        with client.websocket_connect("/m/devbox/ws/runs/live", headers=ws_headers) as ws:
            assert ws.receive_bytes() == b"hello-bytes"
            ws.send_text("ping")
            assert ws.receive_text() == "echo:ping"
            ws.send_bytes(b"xyz")
            assert ws.receive_bytes() == b"bin:xyz"

        # WebSocket subprotocol forwarding (used by noVNC's binary RFB protocol).
        with client.websocket_connect("/m/devbox/ws/machine/desktop/vnc", headers=ws_headers, subprotocols=["binary"]) as ws:
            assert ws.accepted_subprotocol == "binary"
            assert ws.receive_bytes() == b"RFB 003.008\n"

        # WebSocket held while reconnecting connects once reconnect settles on the server loop.
        assert client.portal is not None
        portal = client.portal
        link.state = "reconnecting"
        portal.call(link.reconnect_settled.clear)

        def finish_reconnect() -> None:
            time.sleep(0.1)
            link.state = "connected"
            portal.call(link.reconnect_settled.set)

        reconnector = threading.Thread(target=finish_reconnect, daemon=True)
        reconnector.start()
        with client.websocket_connect("/m/devbox/ws/runs/live", headers=ws_headers) as ws:
            assert ws.receive_bytes() == b"hello-bytes"
        reconnector.join(timeout=2.0)

        # Unknown upstream run closes cleanly without hanging.
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect("/m/devbox/ws/runs/missing", headers=ws_headers) as ws:
                ws.receive_text()

        # Terminal-only machine refuses in-tab reconnect without an interactive terminal.
        link.terminal = True
        refused = client.post("/m/devbox/api/other-machines/reconnect", headers=headers)
        assert refused.status_code == 409
        link.terminal = False

        # Disconnected machine serves a clean Back page and lost link state.
        disconnected_page = client.get("/m/ghost/")
        assert disconnected_page.status_code == 503
        assert 'href="/"' in disconnected_page.text
        assert client.get("/m/ghost/api/other-machines/link").json()["state"] == "lost"
