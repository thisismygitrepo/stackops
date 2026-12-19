from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import JSONResponse, PlainTextResponse, Response
from starlette.routing import Route, WebSocketRoute
from starlette.testclient import TestClient
from starlette.types import ASGIApp, Receive, Scope, Send
from starlette.websockets import WebSocket

from stackops.scripts.python.helpers.helpers_webui.access_guard import guard_access
from stackops.scripts.python.helpers.helpers_webui.constants import (
    APP_CONTENT_SECURITY_POLICY,
    PROXIED_API_CONTENT_SECURITY_POLICY,
    REPORT_CONTENT_SECURITY_POLICY,
)

TOKEN = "test-access-token-value"
COOKIE_NAME = "stackops_webui_token_8420"


def _make_guarded_app(client_host: str) -> ASGIApp:
    async def ok(_request: Request) -> Response:
        return JSONResponse({"ok": True})

    async def report(_request: Request) -> Response:
        return PlainTextResponse("<html>report</html>", media_type="text/html")

    async def ws_echo(websocket: WebSocket) -> None:
        await websocket.accept()
        await websocket.send_text("pong")
        await websocket.close()

    inner = Starlette(
        routes=[
            Route("/", ok, methods=["GET"]),
            Route("/api/ping", ok, methods=["GET", "POST"]),
            Route("/assets/scripts/state.js", ok, methods=["GET"]),
            Route("/reports/demo.html", report, methods=["GET"]),
            Route("/m/devbox/", ok, methods=["GET"]),
            Route("/m/devbox/dev", ok, methods=["GET"]),
            Route("/m/devbox/api/ping", ok, methods=["GET", "POST"]),
            Route("/m/devbox/reports/demo.html", report, methods=["GET"]),
            WebSocketRoute("/ws/echo", ws_echo),
            WebSocketRoute("/m/devbox/ws/echo", ws_echo),
        ]
    )
    guarded = guard_access(app=inner, token=TOKEN, cookie_name=COOKIE_NAME)

    async def with_client(scope: Scope, receive: Receive, send: Send) -> None:
        patched = {**scope, "client": (client_host, 54321)}
        await guarded(patched, receive, send)

    return with_client


def test_origin_check_allows_https_behind_loopback_proxy_and_sets_secure_cookie() -> None:
    app = _make_guarded_app(client_host="127.0.0.1")
    with TestClient(app, base_url="https://mf-s1.taile712c0.ts.net:8420") as client:
        login = client.get(
            f"""/?token={TOKEN}""",
            headers={"x-forwarded-proto": "https"},
            follow_redirects=False,
        )
        assert login.status_code == 303
        set_cookie = login.headers.get("set-cookie", "")
        assert "HttpOnly" in set_cookie
        assert "Secure" in set_cookie

        ok = client.post(
            "/api/ping",
            headers={
                "x-forwarded-proto": "https",
                "origin": "https://mf-s1.taile712c0.ts.net:8420",
            },
        )
        assert ok.status_code == 200

        wrong_scheme = client.post(
            "/api/ping",
            headers={
                "x-forwarded-proto": "https",
                "origin": "http://mf-s1.taile712c0.ts.net:8420",
            },
        )
        assert wrong_scheme.status_code == 403

        wrong_host = client.post(
            "/api/ping",
            headers={
                "x-forwarded-proto": "https",
                "origin": "https://evil.example",
            },
        )
        assert wrong_host.status_code == 403


def test_non_loopback_client_cannot_spoof_forwarded_https() -> None:
    app = _make_guarded_app(client_host="192.168.0.50")
    with TestClient(app) as client:
        client.cookies.set(COOKIE_NAME, TOKEN)
        spoofed = client.post(
            "/api/ping",
            headers={
                "host": "192.168.0.10:8420",
                "x-forwarded-proto": "https",
                "origin": "https://192.168.0.10:8420",
            },
        )
        assert spoofed.status_code == 403

        direct_http = client.post(
            "/api/ping",
            headers={
                "host": "192.168.0.10:8420",
                "origin": "http://192.168.0.10:8420",
            },
        )
        assert direct_http.status_code == 200


def test_loopback_host_behind_local_passthrough_accepts_rewritten_http_origin() -> None:
    app = _make_guarded_app(client_host="127.0.0.1")
    with TestClient(app) as client:
        client.cookies.set(COOKIE_NAME, TOKEN)
        ok = client.post(
            "/m/devbox/api/ping",
            headers={
                "host": "127.0.0.1:8420",
                "x-forwarded-proto": "https",
                "origin": "http://127.0.0.1:8420",
            },
        )
        assert ok.status_code == 200

        other_port = client.post(
            "/m/devbox/api/ping",
            headers={
                "host": "127.0.0.1:8420",
                "x-forwarded-proto": "https",
                "origin": "http://127.0.0.1:9999",
            },
        )
        assert other_port.status_code == 403


def test_proxied_routes_receive_strict_csp_and_no_store_headers() -> None:
    app = _make_guarded_app(client_host="127.0.0.1")
    with TestClient(app) as client:
        client.cookies.set(COOKIE_NAME, TOKEN)

        page = client.get("/m/devbox/")
        assert page.headers["content-security-policy"] == APP_CONTENT_SECURITY_POLICY
        assert page.headers["cache-control"] == "no-store"

        dev = client.get("/m/devbox/dev")
        assert dev.headers["content-security-policy"] == APP_CONTENT_SECURITY_POLICY
        assert dev.headers["cache-control"] == "no-store"

        api = client.get("/m/devbox/api/ping")
        assert api.headers["content-security-policy"] == PROXIED_API_CONTENT_SECURITY_POLICY
        assert api.headers["cache-control"] == "no-store"
        assert api.headers["x-content-type-options"] == "nosniff"

        report = client.get("/m/devbox/reports/demo.html")
        assert report.headers["content-security-policy"] == REPORT_CONTENT_SECURITY_POLICY
        assert "allow-same-origin" not in report.headers["content-security-policy"]
        assert report.headers["cache-control"] == "no-store"

        asset = client.get("/assets/scripts/state.js")
        assert asset.headers["cache-control"] == "private, no-store"
