import os
import platform
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path

from stackops.scripts.python.helpers.helpers_webui.constants import MACHINE_OPENED_FROM_VARIABLE, MACHINE_PROBLEM_LINES, TOKEN_COOKIE_PREFIX
from stackops.scripts.python.helpers.helpers_webui.other_machines_constants import (
    KEPT_EXIT_NOT_STARTED,
    KEPT_EXIT_STOPPED,
    KEPT_FOLDER_PARTS,
    KEPT_GONE_SECONDS,
    KEPT_HOLD_POLL_SECONDS,
    KEPT_LOG_LIMIT_BYTES,
    KEPT_LOG_NAME,
    KEPT_NOT_STARTED_MARK,
    KEPT_PROBE_SECONDS,
    KEPT_START_POLL_SECONDS,
    KEPT_START_SECONDS,
    KEPT_STOP_MARK,
)
from stackops.scripts.python.helpers.helpers_webui.other_machines_marker import LinkRequest, encode_marker, read_link_request

LINK_IN_LOG = re.compile(r"http://127\.0\.0\.1:(\d+)/\?token=([A-Za-z0-9_-]+)")


@dataclass(frozen=True)
class KeptServer:
    port: int
    token: str


# One request to the web UI on this machine, signed in with its own token. True when it answered with success.
def ask_kept_server(server: KeptServer, method: str, path: str, body: bytes | None) -> bool:
    base = f"""http://127.0.0.1:{server.port}"""
    headers = {"Cookie": f"""{TOKEN_COOKIE_PREFIX}_{server.port}={server.token}"""}
    if body is not None:
        headers |= {"Content-Type": "application/json", "Origin": base}
    request = urllib.request.Request(f"""{base}{path}""", data=body, headers=headers, method=method)
    try:
        # No proxy: one set for this machine's web traffic would be asked for a loopback address.
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(request, timeout=KEPT_PROBE_SECONDS) as response:
            return 200 <= response.status < 300
    except (OSError, urllib.error.HTTPError):
        return False


# The web UI the log's latest access link leads to, if it answers.
def read_live_server(log: Path) -> KeptServer | None:
    links = LINK_IN_LOG.findall(log.read_text(encoding="utf-8", errors="replace")) if log.is_file() else []
    if not links:
        return None
    server = KeptServer(port=int(links[-1][0]), token=links[-1][1])
    return server if ask_kept_server(server=server, method="GET", path="/api/other-machines", body=None) else None


# A process started in an OpenSSH session on Windows ends with that session. One made by the WMI service is not part of it. It starts with the
# account's own environment, not this command's, so what it needs is set on its command line.
def launch_on_windows(command: list[str], marker: str, log: Path) -> str | None:
    line = f"""cmd.exe /d /s /c "set "{MACHINE_OPENED_FROM_VARIABLE}={marker}" && {subprocess.list2cmdline(command)} >> "{log}" 2>&1" """.strip()
    script = (
        f"""$made = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{{ CommandLine = '{line.replace("'", "''")}'; """
        f"""CurrentDirectory = '{str(Path.home()).replace("'", "''")}' }}; if ($made.ReturnValue -ne 0) {{ Write-Error "Win32_Process.Create answered $($made.ReturnValue)"; exit 1 }}"""
    )
    made = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", script], capture_output=True, encoding="utf-8", errors="replace", check=False)
    return None if made.returncode == 0 else f"""Windows did not start it in the background: {made.stderr.strip() or made.stdout.strip()}"""


# Starts the web UI as a process of its own, in no terminal and no SSH session, so it outlives the connection that asked for it. It is the
# ordinary `stackops webui`, with its whole process tree, told where it was opened from.
def start_kept_server(log: Path, request: LinkRequest) -> KeptServer | str:
    stackops = shutil.which("stackops", path=str(Path(sys.executable).parent))
    if stackops is None:
        return f"""it is started through the `stackops` executable, and none sits next to {sys.executable}."""
    if log.is_file() and log.stat().st_size > KEPT_LOG_LIMIT_BYTES:
        log.unlink()
    # Added to, never emptied: another connection may be starting the web UI in this same moment, and both read their answer from here.
    sink = os.open(log, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600)
    offset = os.fstat(sink).st_size
    command = [stackops, "webui", "--port", str(request["port"]), "--no-browser"]
    marker = encode_marker(request["opened_from"])
    process: subprocess.Popen[bytes] | None = None
    if platform.system() == "Windows":
        os.close(sink)
        problem = launch_on_windows(command=command, marker=marker, log=log)
        if problem is not None:
            return problem
    else:
        process = subprocess.Popen(
            command, stdin=subprocess.DEVNULL, stdout=sink, stderr=subprocess.STDOUT, env={**os.environ, MACHINE_OPENED_FROM_VARIABLE: marker}, cwd=str(Path.home()), start_new_session=True
        )
        os.close(sink)
    deadline = time.monotonic() + KEPT_START_SECONDS
    said = ""
    while time.monotonic() < deadline:
        time.sleep(KEPT_START_POLL_SECONDS)
        said = log.read_bytes()[offset:].decode(encoding="utf-8", errors="replace")
        links = LINK_IN_LOG.findall(said)
        if links:
            server = KeptServer(port=int(links[-1][0]), token=links[-1][1])
            if ask_kept_server(server=server, method="GET", path="/api/other-machines", body=None):
                return server
        elif "Cannot listen on" in said or (process is not None and process.poll() is not None):
            # Another connection may have started one in the meantime; then that one is used.
            return read_live_server(log) or f"""it said: {" ".join(said.split()[-40:])}"""
    return f"""it was not up within {KEPT_START_SECONDS:.0f} seconds. It said: {" ".join(said.split()[-40:])}""".rstrip()


# Keeps the SSH connection open for as long as it carries a web UI. Nothing is expected on standard input: its end is how this command
# learns that the connection is gone. The web UI is asked now and then whether it is still there, and its own word on why it stopped is passed on.
# `opener` is what the web UI was told about the machine at the other end. One restarted in place starts with what it was first told, so it
# is told again whenever it has printed something.
def hold_connection(server: KeptServer, log: Path, opener: bytes) -> int:
    closed = threading.Event()
    printed = log.stat().st_size if log.is_file() else 0

    def drain() -> None:
        while os.read(sys.stdin.fileno(), 4096):
            pass
        closed.set()

    threading.Thread(target=drain, name="stackops-webui-hold", daemon=True).start()
    silent_since: float | None = None
    while not closed.wait(KEPT_HOLD_POLL_SECONDS):
        if ask_kept_server(server=server, method="GET", path="/api/other-machines/link", body=None):
            silent_since = None
            size = log.stat().st_size if log.is_file() else 0
            if size != printed:
                printed = size
                ask_kept_server(server=server, method="POST", path="/api/other-machines/opener", body=opener)
            continue
        text = log.read_text(encoding="utf-8", errors="replace") if log.is_file() else ""
        last_link = max(text.rfind("token="), 0)
        stopped = [line for line in text[last_link:].splitlines() if line.startswith(KEPT_STOP_MARK)]
        if stopped:
            print(stopped[-1], flush=True)
            return KEPT_EXIT_STOPPED
        # A web UI restarted in place prints a new access link. The machine it was opened from is given that one.
        restarted = read_live_server(log)
        if restarted is not None:
            server = restarted
            print(f"""http://127.0.0.1:{server.port}/?token={server.token}""", flush=True)
            silent_since = None
            continue
        silent_since = silent_since or time.monotonic()
        if time.monotonic() - silent_since >= KEPT_GONE_SECONDS:
            last_words = " ".join([line.strip() for line in text[last_link:].splitlines()[1:] if line.strip() != ""][-MACHINE_PROBLEM_LINES:])
            print(f"""{KEPT_STOP_MARK}it ended without saying why. {last_words}""".rstrip(), flush=True)
            return KEPT_EXIT_STOPPED
    return 0


# What `stackops webui --opened-from` runs on the machine being opened: finds the web UI that is already running for this account or starts
# one, prints its access link for the machine at the other end of the SSH connection, and stays for as long as that connection does.
def attach_kept_server(marker: str) -> int:
    try:
        request = read_link_request(marker)
    except ValueError as error:
        print(f"""Reading what the opening machine sent failed: {error}""", flush=True)
        return 2
    folder = Path.home().joinpath(*KEPT_FOLDER_PARTS)
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    log = folder.joinpath(KEPT_LOG_NAME)
    server = read_live_server(log)
    if server is None:
        started = start_kept_server(log=log, request=request)
        if isinstance(started, str):
            print(f"""{KEPT_NOT_STARTED_MARK}{started}""", flush=True)
            return KEPT_EXIT_NOT_STARTED
        server = started
    # Its pages show the way back to the machine that connected last, at the address that machine's server has now.
    opener = f"""{{"marker": "{encode_marker(request["opened_from"])}"}}""".encode()
    ask_kept_server(server=server, method="POST", path="/api/other-machines/opener", body=opener)
    print(f"""http://127.0.0.1:{server.port}/?token={server.token}""", flush=True)
    print(f"""This connection carries the StackOps web UI of {platform.node()} to {request["opened_from"]["name"]}. Closing it leaves the web UI running here.""", flush=True)
    return hold_connection(server=server, log=log, opener=opener)
