import json
import os
import platform
import secrets
import socket
import sys
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.constants import DEFAULT_PORT, PORT_PROBE_SECONDS
from stackops.scripts.python.helpers.helpers_webui.server_restart_constants import SERVER_LAUNCH_VARIABLE


# What `stackops webui` hands the server it starts, as JSON in one environment variable, so the access token is in no command line.
# `start` is a first start, `resume` one that carries on for a server that asked to be started again, and `check` one that only loads the
# code and exits (`server_restart_check.py`). `listener_fd` is the listening socket itself: `stackops webui` opens it and keeps it open from
# one server to the next, so the port never closes and nothing else can take it. It is None on Windows, where a socket does not pass down
# through `uv run`; each server there binds `port` itself. `executable` and `arguments` are the command line that started it all.
class ServerLaunch(TypedDict):
    mode: Literal["start", "resume", "check"]
    token: str
    port: int
    listener_fd: int | None
    executable: str
    arguments: list[str]


def open_listener(host: str, port: int | None) -> socket.socket:
    from rich.console import Console

    console = Console()
    family = socket.AF_INET6 if ":" in host else socket.AF_INET
    local_host = "127.0.0.1" if host == "0.0.0.0" else "::1" if host == "::" else host
    requested_port = DEFAULT_PORT if port is None else port
    try:
        # macOS lets an all-interfaces listener and a loopback one share a port without an error, and the loopback one then takes every local connection.
        with socket.socket(family) as probe:
            probe.settimeout(PORT_PROBE_SECONDS)
            if requested_port != 0 and probe.connect_ex((local_host, requested_port)) == 0:
                raise OSError(f"""another server already answers on {local_host}:{requested_port}""")
        return socket.create_server((host, requested_port), family=family)
    except OSError as error:
        if port is not None:
            console.print(f"""[red]Cannot listen on {host}:{port}[/red] ({error}). Choose another port with --port, or --port 0 for a free one.""")
            raise SystemExit(1) from error
        listener = socket.create_server((host, 0), family=family)
        console.print(f"""[dim]Port {DEFAULT_PORT} is in use ({error}), so this start uses a free port instead.[/dim]""")
        return listener


# What `stackops webui` does before it starts its server. The socket is returned so that it stays open for as long as this process holds it.
def prepare_launch(host: str, port: int | None, executable: str) -> tuple[ServerLaunch, socket.socket | None]:
    handed = os.environ.pop(SERVER_LAUNCH_VARIABLE, None)
    if handed is None:
        listener = open_listener(host=host, port=port)
        launch: ServerLaunch = {
            "mode": "start", "token": secrets.token_urlsafe(32), "port": listener.getsockname()[1], "listener_fd": None, "executable": executable, "arguments": sys.argv[1:],
        }
        if platform.system() == "Windows":
            listener.close()
            return launch, None
        listener.set_inheritable(True)
        return {**launch, "listener_fd": listener.fileno()}, listener
    handed_launch: ServerLaunch = json.loads(handed)
    resumed: ServerLaunch = {**handed_launch, "executable": executable, "arguments": sys.argv[1:]}
    if resumed["listener_fd"] is None:
        return resumed, None
    listener = socket.socket(fileno=resumed["listener_fd"])
    listener.set_inheritable(True)
    return resumed, listener


# What `stackops webui` does when its server exited asking to be started again.
# On macOS and Linux this process turns into the new `stackops webui`: the process the terminal or the SSH connection started stays the same
# one, the listening socket stays open in it, and everything it runs from here on is the code on disk. That call does not return.
# Windows cannot replace a running program. The first `stackops webui` stays and runs each next one under it: it gets the command to run,
# and a later one gets None and passes the request up by exiting with the same code.
def start_again(launch: ServerLaunch) -> tuple[list[str], dict[str, str]] | None:
    command = [launch["executable"], *launch["arguments"]]
    resume: ServerLaunch = {**launch, "mode": "resume"}
    environment = {**os.environ, SERVER_LAUNCH_VARIABLE: json.dumps(resume)}
    if platform.system() != "Windows":
        sys.stdout.flush()
        sys.stderr.flush()
        os.execve(command[0], command, environment)
    return None if launch["mode"] == "resume" else (command, environment)
