import typer


def ensure_webui_bundle() -> None:
    import shutil
    import subprocess
    import sys

    from stackops.scripts.python.helpers.helpers_webui.constants import ENTRY_PAGE, WEB_ASSETS_ROOT
    from stackops.utils.source_of_truth import REPO_ROOT

    if (WEB_ASSETS_ROOT / ENTRY_PAGE).is_file():
        return

    frontend = REPO_ROOT / "webui"
    if not (frontend / "package-lock.json").is_file():
        raise typer.BadParameter("The Web UI bundle is missing. Reinstall StackOps to restore it.")
    npm = shutil.which("npm")
    if npm is None:
        raise typer.BadParameter("Install Node.js and npm to build the Web UI from this checkout.")
    typer.echo("Building the Web UI for this checkout…", err=True)
    subprocess.run([npm, "run", "build:clean"], cwd=frontend, check=True, stdout=sys.stderr)


def webui(host: str, port: int | None, open_browser: bool) -> None:
    import json
    import os
    import platform
    import shutil
    import signal
    import subprocess
    import sys
    from pathlib import Path

    from stackops.scripts.python.helpers.helpers_webui.constants import (
        LAUNCH_PATH_VARIABLE,
        LAUNCH_VIRTUAL_ENV_VARIABLE,
        SERVER_RUNTIME_DEPENDENCIES,
        WINDOWS_PTY_DEPENDENCY,
    )
    from stackops.scripts.python.helpers.helpers_webui.server_restart_constants import RESTART_EXIT_CODE, SERVER_LAUNCH_VARIABLE
    from stackops.scripts.python.helpers.helpers_webui.server_restart_launch import prepare_launch, start_again

    stackops_executable = shutil.which("stackops", path=str(Path(sys.executable).parent))
    if stackops_executable is None:
        raise typer.BadParameter(f"""The web UI runs commands through the `stackops` executable, and none sits next to {sys.executable}.""")
    ensure_webui_bundle()
    dependencies = [*SERVER_RUNTIME_DEPENDENCIES, *([WINDOWS_PTY_DEPENDENCY] if platform.system() == "Windows" else [])]
    worker_source = f"""from stackops.scripts.python.helpers.helpers_webui.server_main import run_server
run_server(host={host!r}, port={port!r}, open_browser={open_browser!r}, stackops_executable={stackops_executable!r}, working_directory={str(Path.cwd())!r})
"""
    command = ["uv", "run", "--no-project", "--python", sys.executable]
    for dependency in dependencies:
        command.extend(["--with", dependency])
    command.extend(["python", "-c", worker_source])
    # The port is opened here and stays open in this process, and the access token is made here, so that a server restarted from its page
    # (`server_restart_launch.py`) comes back at the same address with the same sign-in. `_listener` is held only to keep that socket open.
    launch, _listener = prepare_launch(host=host, port=port, executable=stackops_executable)
    environment = {**os.environ, LAUNCH_PATH_VARIABLE: os.environ["PATH"], LAUNCH_VIRTUAL_ENV_VARIABLE: os.environ.get("VIRTUAL_ENV", ""), SERVER_LAUNCH_VARIABLE: json.dumps(launch)}
    while True:
        server = subprocess.Popen(command, env=environment, pass_fds=() if launch["listener_fd"] is None else (launch["listener_fd"],))
        # Ctrl+C reaches the whole terminal group, but a plain `kill` reaches only this process and would leave the server holding the port.
        signal.signal(signal.SIGTERM, lambda _number, _frame: server.terminate())
        try:
            return_code = server.wait()
        except KeyboardInterrupt:  # Ctrl+C reaches the server too; wait for it to stop its running commands.
            return_code = server.wait()
        if return_code != RESTART_EXIT_CODE:
            raise typer.Exit(code=return_code)
        # The server asked to be started again on the code on disk. On macOS and Linux the next line does not return.
        next_start = start_again(launch=launch)
        if next_start is None:
            raise typer.Exit(code=RESTART_EXIT_CODE)
        command, environment = next_start
