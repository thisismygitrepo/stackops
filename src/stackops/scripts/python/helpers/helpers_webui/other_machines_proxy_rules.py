import html
import re
from collections.abc import Iterable
from typing import Final
from urllib.parse import unquote

from stackops.scripts.python.helpers.helpers_webui.constants import MACHINE_NAME_PATTERN, TOKEN_COOKIE_PREFIX

MACHINE_NAME_MATCH: Final[re.Pattern[str]] = re.compile(MACHINE_NAME_PATTERN)

HOP_BY_HOP_HEADERS: Final[frozenset[str]] = frozenset(
    {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "proxy-connection", "te", "trailer", "trailers", "transfer-encoding", "upgrade"}
)
STRIPPED_REQUEST_HEADERS: Final[frozenset[str]] = HOP_BY_HOP_HEADERS | frozenset({"host", "cookie", "origin", "referer", "authorization"})
STRIPPED_REQUEST_PREFIXES: Final[tuple[str, ...]] = ("cf-access-", "tailscale-", "x-forwarded-")

STRIPPED_RESPONSE_HEADERS: Final[frozenset[str]] = HOP_BY_HOP_HEADERS | frozenset(
    {
        "set-cookie",
        "location",
        "content-security-policy",
        "content-security-policy-report-only",
        "x-frame-options",
        "x-content-type-options",
        "referrer-policy",
        "strict-transport-security",
        "access-control-allow-origin",
        "access-control-allow-credentials",
        "access-control-allow-headers",
        "access-control-allow-methods",
        "access-control-expose-headers",
    }
)

# Active document and script types that a remote `/api/` endpoint must never return into this server's origin.
FORBIDDEN_API_MEDIA_TYPES: Final[frozenset[str]] = frozenset(
    {"text/html", "application/xhtml+xml", "image/svg+xml", "text/javascript", "application/javascript", "application/ecmascript", "text/ecmascript"}
)

DISCONNECTED_PAGE_TEMPLATE: Final[str] = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>StackOps · {machine} is not connected</title>
<style>
:root {{ color-scheme: light dark; }}
body {{ margin: 0; min-height: 100vh; display: grid; place-items: center; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }}
main {{ max-width: 460px; padding: 32px; }}
h1 {{ margin: 0 0 8px; font-size: 20px; }}
p {{ margin: 0 0 12px; opacity: 0.78; }}
a {{ color: inherit; }}
</style>
</head>
<body>
<main>
<h1>{machine} is not connected</h1>
<p>This tab shows {machine}, which is not open through {here} right now. Open it again from {here}'s Machines list.</p>
<p><a href="/">Back to {here}</a></p>
</main>
</body>
</html>
"""


def is_valid_machine_name(name: str) -> bool:
    return MACHINE_NAME_MATCH.fullmatch(name) is not None


# Rejects path traversal, backslashes, NUL bytes, leading slashes and empty segments in both raw and percent-decoded forms.
def sanitize_subpath(rest: str) -> str | None:
    if rest == "":
        return None
    for candidate in (rest, unquote(rest)):
        if candidate.startswith("/") or "\\" in candidate or "\x00" in candidate:
            return None
        if any(segment in ("", ".", "..") for segment in candidate.split("/")):
            return None
    return rest


def build_upstream_headers(incoming: Iterable[tuple[str, str]], tunnel_port: int, remote_port: int, token: str, include_origin: bool) -> list[tuple[str, str]]:
    forwarded: list[tuple[str, str]] = []
    for raw_name, value in incoming:
        lower = raw_name.lower()
        if lower in STRIPPED_REQUEST_HEADERS or lower.startswith(STRIPPED_REQUEST_PREFIXES):
            continue
        forwarded.append((raw_name, value))
    forwarded.append(("cookie", f"""{TOKEN_COOKIE_PREFIX}_{remote_port}={token}"""))
    if include_origin:
        forwarded.append(("origin", f"""http://127.0.0.1:{tunnel_port}"""))
    return forwarded


def filter_response_headers(upstream_headers: Iterable[tuple[str, str]]) -> list[tuple[bytes, bytes]]:
    return [
        (name.lower().encode("latin-1"), value.encode("latin-1"))
        for name, value in upstream_headers
        if name.lower() not in STRIPPED_RESPONSE_HEADERS
    ]


def media_type_of(content_type: str) -> str:
    return content_type.partition(";")[0].strip().lower()


def is_api_media_type_allowed(content_type: str) -> bool:
    return media_type_of(content_type) not in FORBIDDEN_API_MEDIA_TYPES


def is_report_media_type_allowed(content_type: str) -> bool:
    return media_type_of(content_type) in ("", "text/html")


def render_disconnected_page(machine: str, here_name: str) -> str:
    return DISCONNECTED_PAGE_TEMPLATE.format(machine=html.escape(machine), here=html.escape(here_name))
