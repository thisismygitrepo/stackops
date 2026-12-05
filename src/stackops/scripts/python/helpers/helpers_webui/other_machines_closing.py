import asyncio
import time
import urllib.error
import urllib.request

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from stackops.scripts.python.helpers.helpers_webui.constants import MACHINE_CHECK_SECONDS, TOKEN_COOKIE_PREFIX
from stackops.scripts.python.helpers.helpers_webui.other_machines_links import MachineLink, close_link
from stackops.scripts.python.helpers.helpers_webui.other_machines_requests import read_fields


# The two ways a machine opened from this server is let go of. Disconnecting ends the connection only: the web UI on the other machine and
# its tasks go on, until it stops by its own rule. Stopping asks that web UI, through the tunnel, to end, and its tasks end with it.
def closing_routes(links: dict[str, MachineLink]) -> list[BaseRoute]:
    async def disconnect(request: Request) -> Response:
        fields = await read_fields(request)
        if isinstance(fields, JSONResponse):
            return fields
        link = links.pop(str(fields["name"]), None)
        if link is not None:
            await close_link(link)
        return Response(status_code=204)

    def ask_to_stop(link: MachineLink) -> str | None:
        assert link.session.link is not None
        base = f"""http://127.0.0.1:{link.plan.tunnel_port}"""
        headers = {"Cookie": f"""{TOKEN_COOKIE_PREFIX}_{link.plan.remote_port}={link.session.link[1]}""", "Origin": base, "Content-Type": "application/json"}
        asked = urllib.request.Request(f"""{base}/api/other-machines/stop-here""", data=b"{}", headers=headers, method="POST")
        try:
            with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(asked, timeout=MACHINE_CHECK_SECONDS):
                return None
        except (OSError, urllib.error.HTTPError) as error:
            return str(error)

    async def stop_there(request: Request) -> Response:
        fields = await read_fields(request)
        if isinstance(fields, JSONResponse):
            return fields
        name = str(fields["name"])
        link = links.get(name)
        if link is None or link.state != "connected":
            return JSONResponse({"error": f"""{name} is not connected. Its web UI is asked to stop through the connection, so connect first."""}, status_code=409)
        refused = await asyncio.to_thread(ask_to_stop, link)
        if refused is not None:
            return JSONResponse({"error": f"""Asking the web UI on {name} to stop failed: {refused}"""}, status_code=502)
        # The machine stays in the list as stopped, so a tab that still shows it reads why and can start it again. The connection ends by
        # itself once the web UI has; this answer waits for that, so the list drawn after it shows the machine as it is.
        deadline = time.monotonic() + MACHINE_CHECK_SECONDS
        while link.state == "connected" and time.monotonic() < deadline:
            await asyncio.sleep(0.2)
        return Response(status_code=204)

    return [Route("/api/other-machines/disconnect", disconnect, methods=["POST"]), Route("/api/other-machines/stop", stop_there, methods=["POST"])]
