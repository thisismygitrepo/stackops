import os
import platform
import re
import shutil
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path

from stackops.scripts.python.helpers.helpers_webui.constants import (
    DEFAULT_HOST,
    LAUNCH_PATH_VARIABLE,
    LAUNCH_VIRTUAL_ENV_VARIABLE,
    MACHINE_OPENED_FROM_VARIABLE,
    SERVER_RUNTIME_DEPENDENCIES,
    VENDOR_CACHE_FOLDER,
    WINDOWS_PTY_DEPENDENCY,
)
from stackops.scripts.python.helpers.helpers_webui.webui_check_constants import (
    DROPPED_VARIABLES,
    KEPT_VARIABLES,
    MULTIPLEXER_VARIABLE_STARTS,
    RUNTIME_FOLDER,
    RUNTIME_FOLDER_VARIABLE,
    SERVER_LINK_PATTERN,
    SERVER_START_SECONDS,
    SERVER_STOP_SECONDS,
    SERVER_WATCH_SECONDS,
    SOCKET_FOLDER_VARIABLES,
    WINDOWS_HOME_FOLDERS,
)


@dataclass(frozen=True)
class ScratchServer:
    process: subprocess.Popen[bytes]
    link: str
    home: Path


@dataclass(frozen=True)
class ServerProblem:
    message: str


# A web UI server of the check's own, on a free port. Its home folder and its working folder are new and empty, under `scratch`, so nothing it
# shows comes from the person's settings, vault or projects, and nothing a page does can reach them. It serves the web assets in `assets_root`.
# It is started the way `stackops webui` starts its worker (`cli_webui.py`); a change to how that is done belongs here too.
def start_scratch_server(scratch: Path, assets_root: Path) -> ScratchServer | ServerProblem:
    stackops_executable = shutil.which("stackops", path=str(Path(sys.executable).parent))
    uv = shutil.which("uv")
    if stackops_executable is None:
        return ServerProblem(message=f"""The check's own web UI server was not started: no `stackops` executable sits next to {sys.executable}.""")
    if uv is None:
        return ServerProblem(message="The check's own web UI server was not started: `uv` is not installed, and the server runs through it.")
    home, work, log_path = scratch.joinpath("home"), scratch.joinpath("work"), scratch.joinpath("server.log")
    home.mkdir()
    work.mkdir()
    # The vendor files (the terminal, the charts) are public and kept by their hash, so the ones already fetched are handed over as a copy.
    cache_home = os.environ.get("XDG_CACHE_HOME", "")
    fetched = (Path(cache_home).expanduser() if cache_home != "" else Path.home().joinpath(".cache")).joinpath("stackops", VENDOR_CACHE_FOLDER)
    if fetched.is_dir():
        shutil.copytree(fetched, home.joinpath(".cache", "stackops", VENDOR_CACHE_FOLDER))
    # uv keeps its packages in the person's cache, which starts the worker without fetching anything. The worker then forgets where that is,
    # so what the pages measure and run finds an empty cache under the new home. It also watches for the check itself: a check that is killed
    # cannot stop its server, so the server stops when the check is gone.
    worker_source = f"""import os
import signal
import threading
import time
from pathlib import Path
import psutil
from stackops.scripts.python.helpers.helpers_webui import server_app
from stackops.scripts.python.helpers.helpers_webui.server_main import run_server
def leave_with_the_check():
    while psutil.pid_exists({os.getpid()}):
        time.sleep({SERVER_WATCH_SECONDS})
    os.kill(os.getpid(), signal.SIGTERM)
threading.Thread(target=leave_with_the_check, daemon=True).start()
del os.environ["UV_CACHE_DIR"]
server_app.WEB_ASSETS_ROOT = Path({str(assets_root)!r})
run_server(host={DEFAULT_HOST!r}, port=0, open_browser=False, stackops_executable={stackops_executable!r}, working_directory={str(work)!r})
"""
    command = [uv, "run", "--no-project", "--python", sys.executable]
    for dependency in [*SERVER_RUNTIME_DEPENDENCIES, *([WINDOWS_PTY_DEPENDENCY] if platform.system() == "Windows" else [])]:
        command.extend(["--with", dependency])
    command.extend(["python", "-c", worker_source])
    # Where uv's cache is has to be asked before the home folder changes. A variable that names a file or folder of the real home (a
    # program's settings, its sign-in, its cache) is left out, so that every program the server runs looks under the new home.
    uv_cache = subprocess.run([uv, "cache", "dir"], capture_output=True, text=True, check=False).stdout.strip()
    real_home = f"""{Path.home()}{os.sep}"""
    environment = {
        name: value
        for name, value in os.environ.items()
        if name in KEPT_VARIABLES
        or not (name in DROPPED_VARIABLES or name == MACHINE_OPENED_FROM_VARIABLE or name.startswith(MULTIPLEXER_VARIABLE_STARTS) or f"""{value}{os.sep}""".startswith(real_home))
    }
    environment.update(
        {"HOME": str(home), "USERPROFILE": str(home), "UV_CACHE_DIR": uv_cache, LAUNCH_PATH_VARIABLE: os.environ["PATH"], LAUNCH_VIRTUAL_ENV_VARIABLE: os.environ.get("VIRTUAL_ENV", "")}
    )
    # The server looks for the sockets of sessions and agents in a folder of the check's own, where nothing listens. On Linux, systemd keeps
    # the person's services in the folder tuios uses as well, and the Startup programs page asks it: a system that has that folder keeps it,
    # so tuios sessions there stay in the server's sight.
    runtime = scratch.joinpath(RUNTIME_FOLDER)
    runtime.mkdir(mode=0o700)
    environment.update(dict.fromkeys(SOCKET_FOLDER_VARIABLES, str(runtime)))
    if platform.system() != "Linux" or RUNTIME_FOLDER_VARIABLE not in os.environ:
        environment[RUNTIME_FOLDER_VARIABLE] = str(runtime)
    if platform.system() == "Windows":
        for name, parts in WINDOWS_HOME_FOLDERS.items():
            home.joinpath(*parts).mkdir(parents=True)
            environment[name] = str(home.joinpath(*parts))
    with log_path.open("wb") as log:
        # A group of its own, so that Ctrl+C in the terminal reaches the check first, which then stops the server itself.
        process = subprocess.Popen(command, cwd=work, env=environment, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
    try:
        deadline = time.monotonic() + SERVER_START_SECONDS
        while time.monotonic() < deadline and process.poll() is None:
            found = re.search(SERVER_LINK_PATTERN, log_path.read_text(encoding="utf-8", errors="replace"))
            if found is not None:
                return ScratchServer(process=process, link=found.group(0), home=home)
            time.sleep(0.1)
    except BaseException:
        stop_scratch_server(process=process, scratch=scratch)
        raise
    stop_scratch_server(process=process, scratch=scratch)
    said = " ".join(log_path.read_text(encoding="utf-8", errors="replace").split())[-600:]
    return ServerProblem(message=f"""The check's own web UI server did not start: it stopped, or gave no link within {SERVER_START_SECONDS:.0f} seconds. It said: {said or "nothing"}""")


# The server and everything it started: uv, the worker, and any command a page was still running. A helper that cut itself loose from the
# server (gpg starts one for the home folder it is asked about) is found by the check's own folder, which its command line names.
def stop_scratch_server(process: subprocess.Popen[bytes], scratch: Path) -> None:
    import psutil

    def end(members: list[psutil.Process]) -> None:
        for member in members:
            try:
                member.terminate()
            except psutil.NoSuchProcess:
                pass
        _gone, alive = psutil.wait_procs(members, timeout=SERVER_STOP_SECONDS)
        for member in alive:
            try:
                member.kill()
            except psutil.NoSuchProcess:
                pass

    try:
        root = psutil.Process(process.pid)
        end(members=[*root.children(recursive=True), root])
    except psutil.NoSuchProcess:
        pass
    process.wait()
    strays: list[psutil.Process] = []
    for other in psutil.process_iter():
        try:
            if any(str(scratch) in part for part in other.cmdline()):
                strays.append(other)
        except psutil.Error:
            continue
    end(members=strays)
