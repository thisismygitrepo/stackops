from typing import Annotated
from pathlib import Path

import typer


def bind_wsl_port(port: Annotated[int, typer.Argument(help="Port number to bind", min=1, max=65535)]) -> None:
    code = f"""
if ! command -v netsh.exe >/dev/null 2>&1; then
  echo "netsh.exe is not available. Run this command from WSL on Windows."
  exit 1
fi

if ! command -v ip >/dev/null 2>&1; then
  echo "ip is not available. Run this command from WSL."
  exit 1
fi

wsl_ip="$(ip -4 route get 1.1.1.1 | sed -nE 's/.* src ([0-9.]+).*/\\1/p' | head -n 1)"
if [ -z "$wsl_ip" ]; then
  echo "Could not detect the WSL IPv4 address from the default route."
  exit 1
fi

netsh.exe interface portproxy delete v4tov4 listenport={port} listenaddress=0.0.0.0 >/dev/null 2>&1
netsh.exe interface portproxy add v4tov4 listenport={port} listenaddress=0.0.0.0 connectport={port} connectaddress="$wsl_ip"

"""
    import os

    from stackops.utils.code import exit_then_run_shell_script, run_shell_script

    op_program_path_raw = os.environ.get("OP_PROGRAM_PATH")
    if op_program_path_raw is not None and not Path(op_program_path_raw).exists():
        exit_then_run_shell_script(code)
    proc = run_shell_script(code, display_script=True, clean_env=False)
    if proc.returncode != 0:
        raise typer.Exit(code=proc.returncode)


def open_wsl_port(ports: Annotated[str, typer.Argument(..., help="Comma-separated ports or port ranges (e.g., '8080,3000-3005,443')")]) -> None:
    """🔥 Open Windows firewall ports for WSL (Windows only)."""
    import stackops.utils.ssh_utils.wsl as wsl_utils

    wsl_utils.open_wsl_port(ports)


def link_wsl_and_windows_home(
    windows_username: Annotated[
        str | None, typer.Option("--windows-username", "-u", help="Windows username to use (optional, auto-detected if not provided)")
    ] = None,
) -> None:
    """🔗 Link WSL home and Windows home directories."""
    import stackops.utils.ssh_utils.wsl as wsl_utils

    wsl_utils.link_wsl_and_windows(windows_username)


def connect_wifi(
    ssid: Annotated[
        str | None,
        typer.Option(
            "-n", "--ssid",
            help="Network to join: an SSID or a vault entry's name. Its password comes from the vault when saved there. Without it, the strongest saved network in range is joined.",
        ),
    ] = None,
    interactive: Annotated[
        bool, typer.Option("-i", "--interactive", help="🔍 Pick a network from the scanned list. Saved ones are marked and need no password.")
    ] = False,
    list_: Annotated[bool, typer.Option("-l", "--list", help="📡 List the networks in range and mark the ones saved in the vault.")] = False,
    password_file: Annotated[Path | None, typer.Option("--password-file", "-f", help="Read the network password from a file; '-' reads stdin.")] = None,
    password_env: Annotated[str | None, typer.Option("--password-env", "-E", help="Environment variable containing the network password.")] = None,
    save: Annotated[
        bool,
        typer.Option("--save", "-s", help="💾 Take a new password, join, then keep the network and its password in the vault."),
    ] = False,
    save_only: Annotated[
        bool, typer.Option("--save-only", "-S", help="💾 Take a password and keep it with --ssid in the vault, without joining the network.")
    ] = False,
    output_json: Annotated[bool, typer.Option("--json", "-j", help="Print network inventory or connection receipt as JSON.")] = False,
) -> None:
    import json
    import subprocess

    from stackops.utils.cli_utils.interaction import require_interactive

    has_password_source = password_file is not None or password_env is not None
    if list_ and (ssid is not None or interactive or has_password_source or save or save_only):
        raise typer.BadParameter("--list cannot be combined with connection options.")
    if interactive:
        if ssid is not None or has_password_source or save_only or output_json:
            raise typer.BadParameter("--interactive cannot be combined with an SSID, password source, --save-only, or --json.")
        require_interactive("WiFi network selection; use --ssid and a password source")
    if ssid == "":
        raise typer.BadParameter("--ssid must not be empty.")
    if ssid is None and not interactive and (has_password_source or save or save_only):
        raise typer.BadParameter("--password-file, --password-env, --save and --save-only need --ssid.")
    if password_file is not None and password_env is not None:
        raise typer.BadParameter("Choose one of --password-file and --password-env.")
    if save and save_only:
        raise typer.BadParameter("Choose one of --save and --save-only.")

    from stackops.scripts.python.helpers.helpers_network import wifi_join

    try:
        if list_:
            wifi_join.show_networks(as_json=output_json)
            return
        if interactive:
            receipt = wifi_join.join_picked(save=save)
        elif ssid is None:
            receipt = wifi_join.join_strongest_saved()
        else:
            receipt = wifi_join.join_named(
                ssid, password_file=password_file, password_env=password_env, save=save, save_only=save_only, offer_to_keep=not output_json
            )
    except subprocess.CalledProcessError as error:
        typer.echo(f"WiFi operation failed with exit code {error.returncode}.", err=True)
        raise typer.Exit(1) from None
    except (OSError, RuntimeError) as error:
        typer.echo(str(error), err=True)
        raise typer.Exit(1) from None
    if receipt is None:
        raise typer.Exit(1)
    typer.echo(json.dumps(receipt) if output_json else wifi_join.describe_receipt(receipt))


def get_app() -> typer.Typer:
    device_app = typer.Typer(
        help="📱 <d> Device subcommands", no_args_is_help=True, add_help_option=True, add_completion=False,
        context_settings={"help_option_names": ["-h", "--help"]},
    )
    device_app.command(name="connect-wifi", no_args_is_help=False, help="📶 <c> Connect to a saved or selected WiFi network, or save one in the vault.")(connect_wifi)
    device_app.command(name="c", no_args_is_help=False, hidden=True)(connect_wifi)

    device_app.command(name="bind-wsl-port", help="🔌 <b> Bind WSL port to Windows host", no_args_is_help=True)(bind_wsl_port)
    device_app.command(name="b", help="Bind WSL port to Windows host", hidden=True, no_args_is_help=True)(bind_wsl_port)

    device_app.command(name="open-wsl-port", no_args_is_help=True, help="🔥 <o> Open Windows firewall ports for WSL.", hidden=False)(open_wsl_port)
    device_app.command(name="o", no_args_is_help=True, help="Open Windows firewall ports for WSL.", hidden=True)(open_wsl_port)

    device_app.command(name="link-wsl-windows", no_args_is_help=False, help="🔗 <l> Link WSL home and Windows home directories.", hidden=False)(
        link_wsl_and_windows_home
    )
    device_app.command(name="l", no_args_is_help=False, help="Link WSL home and Windows home directories.", hidden=True)(link_wsl_and_windows_home)
    return device_app
