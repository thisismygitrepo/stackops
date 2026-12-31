from typing import Annotated, Literal

import typer

from stackops.utils.cli_utils.ordered_group import ordered_group
from stackops.utils.constants import IS_REPO_DEVELOPER


def show_address(
    output_json: Annotated[bool, typer.Option("--json", "-j", help="Print public, LAN, and interface addresses as JSON.")] = False,
) -> None:
    """📌 Show this computer addresses on network"""
    import subprocess

    import stackops.utils.network.address as helper

    public_ip_address: str | None = None
    loaded_json: helper.PublicIpInfo | None = None
    public_error: str | None = None
    try:
        import sys
        import shutil
        from contextlib import redirect_stdout

        if output_json and shutil.which("ipinfo") is None:
            raise FileNotFoundError("ipinfo is required for public-address JSON; install it with devops software install ipinfo.")
        with redirect_stdout(sys.stderr):
            loaded_json = helper.get_public_ip_address()
    except subprocess.CalledProcessError as error:
        # What the program itself said is the reason; the exception only names the command line and its exit status.
        said = str(error.stderr or "").strip().splitlines()
        public_error = f"""ipinfo said: {said[0]}""" if said else f"""ipinfo ended with exit status {error.returncode} and said nothing."""
        typer.echo(f"Could not fetch public IP address: {error}", err=True)
    except FileNotFoundError as error:
        public_error = str(error)
        typer.echo(f"Could not fetch public IP address: {error}", err=True)
    else:
        from rich import print_json

        if not output_json:
            print_json(data=loaded_json)
        public_ip_address = loaded_json["ip"]

    interfaces = helper.get_all_interface_ipv4_addresses()
    selected_lan_address = helper.select_lan_interface_ipv4(prefer_vpn=False)
    if output_json:
        import json
        from dataclasses import asdict

        typer.echo(json.dumps({"public": loaded_json, "public_error": public_error, "lan": asdict(selected_lan_address) if selected_lan_address is not None else None, "interfaces": [asdict(address) for address in interfaces]}, indent=2))
        if public_error is not None:
            raise typer.Exit(1)
        return

    from rich.table import Table
    from rich.console import Console

    # loc = loaded_json["loc"]
    # cmd = f"""curl "https://maps.geoapify.com/v1/staticmap?style=osm-bright&width=600&height=300&center=lonlat:{loc}&zoom=6&marker=lonlat:{loc};color:%23ff0000;size:medium&apiKey=$GEOAPIFY_API_KEY" -o map.png && chafa map.png"""
    # from stackops.utils.code import run_shell_script
    # run_shell_script(script=cmd)

    table = Table(title="Network Interfaces")
    table.add_column("Interface", style="cyan")
    table.add_column("IP Address", style="green")
    table.add_column("MAC Address", style="magenta")

    for address in interfaces:
        table.add_row(address.interface, address.ipv4_address, address.mac_address or "-")
    if public_ip_address is not None:
        table.add_row("Public IP", public_ip_address, "-")

    console = Console()
    console.print(table)

    if selected_lan_address is not None:
        print(f"LAN IPv4: {selected_lan_address.ipv4_address}")
        if selected_lan_address.mac_address is not None:
            print(f"LAN MAC: {selected_lan_address.mac_address}")
    else:
        print("No LAN IPv4 found.")


def vscode_share(
    action: Annotated[
        Literal["run", "r", "install-service", "i", "uninstall-service", "u", "share-local", "l", "status", "s"],
        typer.Argument(..., help="Action to perform", case_sensitive=False, show_choices=True),
    ],
    name: Annotated[str | None, typer.Option("--name", "-n", help="Name for tunnel/service actions (run, install-service)")] = None,
    path: Annotated[str | None, typer.Option("--path", "-p", help="Server base path for local web mode (share-local)")] = None,
    host: Annotated[str, typer.Option("--host", "-H", help="Host for local web mode (share-local)")] = "0.0.0.0",
    directory: Annotated[
        str | None, typer.Option("--directory", "-d", help="Folder to open in local web mode (share-local), defaults to the current working directory")
    ] = None,
    token: Annotated[str | None, typer.Option("--token", "-t", help="Connection token for local web mode (share-local), defaults to a generated one")] = None,
    token_file: Annotated[str | None, typer.Option("--token-file", "-f", help="File holding the connection token for local web mode (share-local)")] = None,
    no_auth: Annotated[bool, typer.Option("--no-auth", "-N", help="Serve local web mode without a connection token (share-local)")] = False,
    cli_data_dir: Annotated[str | None, typer.Option("--cli-data-dir", "-D", help="VS Code CLI data directory to use for every generated command")] = None,
    extra_args: Annotated[str | None, typer.Option("--extra-args", "-e", help="Extra args to append to the generated VS Code command")] = None,
    background: Annotated[bool, typer.Option("--background", "-B", help="Keep a run/share-local process running after readiness.")] = False,
    output_json: Annotated[bool, typer.Option("--json", "-j", help="Print service status or ready URL/PID/log as JSON.")] = False,
    timeout: Annotated[float, typer.Option("--timeout", "-T", min=1, help="Seconds to wait for command completion or readiness.")] = 60.0,
) -> None:
    """🧑‍💻 Share workspace using VS Code CLI ("code tunnel" / "code serve-web")

    Note: this helper prints recommended commands and optionally runs them.
    If you need more functionality, consult VS Code Tunnels docs: https://code.visualstudio.com/docs/remote/tunnels
    """
    import shlex
    from stackops.utils.cli_utils.interaction import is_interactive

    machine_mode = output_json or background or not is_interactive()

    accept = "--accept-server-license-terms"
    name_part = f"--name {shlex.quote(name)}" if name is not None else ""
    extra = extra_args or ""
    if any(token == "--cli-data-dir" or token.startswith("--cli-data-dir=") for token in shlex.split(extra)):
        raise typer.BadParameter("Pass this option directly to vscode-share instead of through --extra-args", param_hint="--cli-data-dir")
    if cli_data_dir is not None and cli_data_dir.strip() == "":
        raise typer.BadParameter("Value cannot be empty", param_hint="--cli-data-dir")
    cli_data_dir_part = f"--cli-data-dir {shlex.quote(cli_data_dir)}" if cli_data_dir is not None else ""
    action_normalized = {"r": "run", "i": "install-service", "u": "uninstall-service", "l": "share-local", "s": "status"}.get(action, action)
    if background and action_normalized not in {"run", "share-local"}:
        raise typer.BadParameter("--background applies to run and share-local.")
    connection_token: str | None = None
    match action_normalized:
        case "run" | "r":
            cmd = f"code tunnel {name_part} {accept} {cli_data_dir_part} {extra}".strip()
            desc = "Run a one-off VS Code tunnel (foreground)"
        case "install-service" | "i":
            cmd = f"code tunnel service install {accept} {name_part} {cli_data_dir_part} {extra}".strip()
            desc = "Install code tunnel as a service"
        case "uninstall-service" | "u":
            cmd = f"code tunnel service uninstall {cli_data_dir_part} {extra}".strip()
            desc = "Uninstall code tunnel service"
        case "status":
            cmd = f"code tunnel status {cli_data_dir_part}".strip()
            desc = "Inspect VS Code tunnel status"
        case "share-local" | "l":
            from stackops.scripts.python.helpers.helpers_devops.cli_nw_vscode_share import resolve_serve_web_auth, resolve_serve_web_port_part, resolve_share_local_folder

            host_part = f"--host {shlex.quote(host)}" if host else ""
            server_base_path_part = f"--server-base-path {shlex.quote(path)}" if path else ""
            directory = resolve_share_local_folder(directory)
            directory_part = f"--default-folder {shlex.quote(directory)}"
            auth_part, connection_token = resolve_serve_web_auth(extra_args=extra, token=token, token_file=token_file, no_auth=no_auth)
            port_part = resolve_serve_web_port_part(extra_args=extra, host=host)
            cmd = f"code serve-web {accept} {host_part} {port_part} {server_base_path_part} {cli_data_dir_part} {auth_part} {extra} {directory_part}".strip()
            desc = "Run local VS Code web server (serve-web)"
        case _:
            print(f"Unknown action: {action_normalized}")
            return
    from stackops.utils.code import exit_then_run_shell_script
    from stackops.utils.meta import print_code

    if action_normalized in {"run", "install-service"}:
        from stackops.scripts.python.helpers.helpers_devops.vscode_tunnel_auth import get_vscode_tunnel_provider, print_vscode_tunnel_credential_context
        if machine_mode:
            if get_vscode_tunnel_provider(cli_data_dir) is None:
                raise typer.BadParameter("No stored VS Code credential. Run code tunnel user login interactively first.")
            if name is None:
                raise typer.BadParameter("Provide --name for a noninteractive VS Code tunnel launch.")
        else:
            print_vscode_tunnel_credential_context(cli_data_dir)
    if action_normalized == "status" or machine_mode:
        if action_normalized == "share-local":
            from stackops.scripts.python.helpers.helpers_devops.cli_nw_vscode_share import build_http_url, get_serve_web_details
            from stackops.scripts.python.helpers.helpers_devops.network_service import run_network_service

            bind_host, port, base_path = get_serve_web_details(cmd)
            if port == 0:
                raise typer.BadParameter("Use a fixed --port in --extra-args for machine readiness.")
            url_host = "127.0.0.1" if bind_host == "0.0.0.0" else bind_host
            url = build_http_url(url_host, port, base_path, directory, connection_token)
            run_network_service(name="vscode-web", arguments=shlex.split(cmd), host=bind_host, port=port, url=url, over_internet=False, background=background, output_json=output_json, timeout=timeout, url_from_log=False)
        else:
            from stackops.scripts.python.helpers.helpers_devops.vscode_share_runtime import run_vscode_tunnel

            run_vscode_tunnel(arguments=shlex.split(cmd), action=action_normalized, cli_data_dir=cli_data_dir, name=name, background=background, output_json=output_json, timeout=timeout)
        return
    if IS_REPO_DEVELOPER:
        print_code(cmd, lexer="bash", desc=desc)
    if action_normalized == "share-local":
        from stackops.scripts.python.helpers.helpers_devops.cli_nw_vscode_share import print_serve_web_urls

        print_serve_web_urls(cmd, folder_path=directory, connection_token=connection_token)
    exit_then_run_shell_script(cmd)


def get_app() -> typer.Typer:
    from stackops.scripts.python.helpers.helpers_devops import (
        cli_cloudflare,
        cli_device,
        cli_share_file,
        cli_share_server,
        cli_share_temp,
        cli_share_terminal,
        cli_ssh,
    )

    nw_apps = typer.Typer(
        cls=ordered_group((
            "share-terminal", "share-server", "send", "receive", "share-temp-file",
            "ssh", "cloudflare", "device", "show-address", "vscode-share",
        )),
        help="🔐 <n> Network subcommands", no_args_is_help=True, add_help_option=True, add_completion=False,
        context_settings={"help_option_names": ["-h", "--help"]},
    )
    nw_apps.command(name="share-terminal", help="📡 <t> Share terminal via web browser")(cli_share_terminal.share_terminal)
    nw_apps.command(name="t", help="Share terminal via web browser", hidden=True)(cli_share_terminal.share_terminal)

    nw_apps.command(name="share-server", help="🌐 <s> Start local/global server to share files/folders via web browser", no_args_is_help=True)(
        cli_share_server.web_file_explorer
    )
    nw_apps.command(name="s", help="Start local/global server to share files/folders via web browser", hidden=True, no_args_is_help=True)(
        cli_share_server.web_file_explorer
    )

    # app = cli_share_server.get_share_file_app()
    # nw_apps.add_typer(app, name="share-file", help="📁 <f> Share a file via relay server", no_args_is_help=True)
    # nw_apps.add_typer(app, name="f", help="Share a file via relay server", hidden=True, no_args_is_help=True)
    nw_apps.command(name="send", no_args_is_help=True, hidden=False, help="📁 <f> send files from here.")(cli_share_file.share_file_send)
    nw_apps.command(name="f", no_args_is_help=True, hidden=True, help="📁 send files from here.")(cli_share_file.share_file_send)
    nw_apps.command(name="receive", no_args_is_help=True, hidden=False, help="📁 <r> receive files to here.")(cli_share_file.share_file_receive)
    nw_apps.command(name="r", no_args_is_help=True, hidden=True, help="📁 receive files to here.")(cli_share_file.share_file_receive)

    nw_apps.command(name="share-temp-file", help="⏳ <T> Share a file via temp.sh", no_args_is_help=True)(cli_share_temp.upload_file)
    nw_apps.command(name="T", help="Share a file via temp.sh", hidden=True, no_args_is_help=True)(cli_share_temp.upload_file)

    nw_apps.add_typer(cli_ssh.get_app(), name="ssh", help="🔐 <S> SSH subcommands")
    nw_apps.add_typer(cli_ssh.get_app(), name="S", help="SSH subcommands", hidden=True)
    nw_apps.add_typer(cli_cloudflare.get_app(), name="cloudflare", help="🔶 <c> Cloudflare subcommands")
    nw_apps.add_typer(cli_cloudflare.get_app(), name="c", help="Cloudflare subcommands", hidden=True)
    nw_apps.add_typer(cli_device.get_app(), name="device", help="📱 <d> Device subcommands")
    nw_apps.add_typer(cli_device.get_app(), name="d", help="Device subcommands", hidden=True)

    nw_apps.command(name="show-address", help="📌 <a> Show this computer addresses on network")(show_address)
    nw_apps.command(name="a", help="Show this computer addresses on network", hidden=True)(show_address)

    # VS Code Tunnels helper
    nw_apps.command(name="vscode-share", no_args_is_help=True, help="💻 <v> Share workspace via VS Code Tunnels")(vscode_share)
    nw_apps.command(name="v", no_args_is_help=True, hidden=True, help="Share workspace via VS Code Tunnels")(vscode_share)

    return nw_apps
