def run_server(host: str, port: int | None, open_browser: bool, stackops_executable: str, working_directory: str) -> None:
    import json
    import os
    import secrets
    import socket
    import time
    import webbrowser

    from stackops.scripts.python.helpers.helpers_webui.server_restart_code import read_code_state

    # Read before the server's own modules are, so a file that is saved while they load counts as newer than this server.
    started_code = read_code_state()

    import uvicorn
    from rich.console import Console
    from rich.panel import Panel

    from stackops.scripts.python.helpers.helpers_webui.constants import GRACEFUL_SHUTDOWN_SECONDS, TOKEN_COOKIE_PREFIX
    from stackops.scripts.python.helpers.helpers_webui.other_machines_marker import read_opened_from
    from stackops.scripts.python.helpers.helpers_webui.server_app import create_app
    from stackops.scripts.python.helpers.helpers_webui.server_restart_constants import RESTART_EXIT_CODE, SERVER_LAUNCH_VARIABLE
    from stackops.scripts.python.helpers.helpers_webui.server_restart_control import ServerStart
    from stackops.scripts.python.helpers.helpers_webui.server_restart_launch import ServerLaunch, open_listener
    from stackops.utils.network.address import select_lan_ipv4
    from stackops.version import get_stackops_version

    console = Console()
    # Set by `stackops webui` and taken out of the environment, so the commands this server runs do not carry the access token on. Absent when
    # something else calls this function: that server opens its own port, makes its own token, and cannot be started again from its page.
    launch_text = os.environ.pop(SERVER_LAUNCH_VARIABLE, None)
    launch: ServerLaunch | None = None if launch_text is None else json.loads(launch_text)
    is_ipv6 = ":" in host
    listener: socket.socket | None
    if launch is None:
        listener = open_listener(host=host, port=port)
    elif launch["mode"] == "check":
        listener = None
    elif launch["listener_fd"] is None:
        try:
            listener = socket.create_server((host, launch["port"]), family=socket.AF_INET6 if is_ipv6 else socket.AF_INET)
        except OSError as error:
            console.print(f"""[red]Cannot listen on {host}:{launch["port"]}[/red] ({error}).""")
            raise SystemExit(1) from error
    else:
        # The socket `stackops webui` holds open. The tasks this server starts do not get it.
        listener = socket.socket(fileno=launch["listener_fd"])
        listener.set_inheritable(False)
    bound_port: int = 0 if listener is None else listener.getsockname()[1]
    token = secrets.token_urlsafe(32) if launch is None else launch["token"]
    url_host = "localhost" if host in ("0.0.0.0", "::") else f"""[{host}]""" if is_ipv6 else host
    url = f"""http://{url_host}:{bound_port}/?token={token}"""
    if launch is not None and launch["mode"] == "resume":
        console.print(f"""[dim]Restarted with the code on disk, StackOps {get_stackops_version()}. The address and the access link are the same as before.[/dim]""")
    elif listener is not None:
        exposure_note = (
            ""
            if host in ("127.0.0.1", "::1", "localhost")
            else f"""\n[yellow]Listening on {host}: anyone who can reach this port and has the link can run commands on this machine, over plain HTTP.[/yellow]"""
        )
        console.print(Panel("[bold]StackOps web UI[/bold]  [dim]Ctrl+C stops the server and the commands it is running.[/dim]", border_style="blue", expand=False))
        lan_address = select_lan_ipv4(prefer_vpn=False) if host == "0.0.0.0" else None
        if lan_address is None:
            console.print(url, soft_wrap=True, highlight=False, markup=False)
        else:
            console.print("[bold]On this machine[/bold]")
            console.print(url, soft_wrap=True, highlight=False, markup=False)
            console.print("[bold]From other devices on the network[/bold]")
            console.print(f"""http://{lan_address}:{bound_port}/?token={token}""", soft_wrap=True, highlight=False, markup=False)
        console.print(f"""[dim]The link carries this session's access token. It stays the same when the page restarts the server, and changes when the server is stopped and started again.[/dim]{exposure_note}""")
    restart_asked: list[bool] = []

    def exit_for_restart() -> None:
        restart_asked.append(True)
        server.should_exit = True

    app = create_app(
        token=token,
        cookie_name=f"""{TOKEN_COOKIE_PREFIX}_{bound_port}""",
        stackops_executable=stackops_executable,
        working_directory=working_directory,
        opened_from=read_opened_from(),
        start=ServerStart(launch=launch, started_at=time.time(), code=started_code, exit_for_restart=exit_for_restart),
    )
    config = uvicorn.Config(app, log_level="warning", access_log=False, ws="websockets-sansio", timeout_graceful_shutdown=GRACEFUL_SHUTDOWN_SECONDS)
    if listener is None:
        # A running server asked whether the code on disk starts one (`server_restart_check.py`). Everything a start loads is loaded by now.
        config.load()
        return
    server = uvicorn.Server(config)
    if open_browser and (launch is None or launch["mode"] == "start"):
        webbrowser.open(url)
    try:
        server.run(sockets=[listener])
    except KeyboardInterrupt:
        # Once it has shut down, uvicorn raises the Ctrl+C it caught again. That is the normal way to stop this server, so it ends quietly with exit code 0.
        # A restart that was on its way is dropped with it.
        return
    if restart_asked:
        # `stackops webui` starts the next server on this code (`server_restart_launch.py`).
        raise SystemExit(RESTART_EXIT_CODE)
