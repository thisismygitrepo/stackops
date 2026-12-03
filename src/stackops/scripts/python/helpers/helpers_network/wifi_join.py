import json
import re
from pathlib import Path
from typing import Final, Literal, TypedDict

import typer
from rich.table import Table

from stackops.scripts.python.helpers.helpers_network import wifi_conn
from stackops.scripts.python.helpers.helpers_network.wifi_conn_platforms.common import console
from stackops.scripts.python.helpers.helpers_network.wifi_saved import find_saved_network, read_saved_networks, save_network
from stackops.utils.cli_utils.interaction import is_interactive, require_interactive
from stackops.utils.cli_utils.secret_input import read_secret_input
from stackops.utils.options_utils.options import choose_from_options

_SIGNAL_NUMBER: Final[re.Pattern[str]] = re.compile(r"-?\d+")
_UNKNOWN_SIGNAL: Final[int] = -1000


class WifiReceipt(TypedDict):
    status: Literal["connected", "saved"]
    ssid: str
    password_from: Literal["vault", "supplied"]
    vault_entry: str | None
    vault: Literal["unchanged", "added", "replaced"]


def show_networks(as_json: bool) -> None:
    saved_ssids = {network["ssid"] for network in read_saved_networks()}
    networks = wifi_conn.get_available_networks()
    if as_json:
        typer.echo(json.dumps([{**network, "saved": network["ssid"] in saved_ssids} for network in networks], indent=2))
        return
    table = Table(title="Available WiFi Networks")
    table.add_column("Index", style="cyan", no_wrap=True)
    table.add_column("SSID", style="green")
    table.add_column("Signal Strength", style="yellow")
    table.add_column("Saved", style="cyan", justify="center")
    for index, network in enumerate(networks, start=1):
        table.add_row(str(index), network["ssid"], network["signal"], "✓" if network["ssid"] in saved_ssids else "")
    console.print(table)
    out_of_range = sorted(saved_ssids - {network["ssid"] for network in networks})
    if len(out_of_range) > 0:
        console.print(f"""Saved in the vault but not in range: {", ".join(out_of_range)}""", markup=False)


# `--save` and `--save-only` mean a new password is being supplied, so the vault's own copy is used only without them.
def join_named(name: str, password_file: Path | None, password_env: str | None, save: bool, save_only: bool, offer_to_keep: bool) -> WifiReceipt:
    has_source = password_file is not None or password_env is not None
    keep = save or save_only
    if has_source and not keep:
        wifi_conn.connect_to_new_network(name, read_secret_input(value=None, file=password_file, env=password_env, prompt="WiFi password"))
        return {"status": "connected", "ssid": name, "password_from": "supplied", "vault_entry": None, "vault": "unchanged"}
    entry = find_saved_network(name, read_saved_networks())
    ssid = name if entry is None else entry["ssid"]
    if entry is not None and not keep:
        wifi_conn.connect_to_new_network(ssid, entry["password"])
        return {"status": "connected", "ssid": ssid, "password_from": "vault", "vault_entry": entry["entry"], "vault": "unchanged"}
    if not has_source and not is_interactive():
        reason = f"""'{name}' is not saved in the vault""" if entry is None else "--save and --save-only take a new password"
        raise RuntimeError(f"""{reason}. Supply the password with --password-file or --password-env.""")
    password = read_secret_input(value=None, file=password_file, env=password_env, prompt=f"""Password for '{ssid}': """)
    if not save_only:
        wifi_conn.connect_to_new_network(ssid, password)
    if not keep and not (offer_to_keep and typer.confirm(f"""Keep '{ssid}' and its password in the vault?""", default=False)):
        return {"status": "connected", "ssid": ssid, "password_from": "supplied", "vault_entry": None, "vault": "unchanged"}
    outcome = save_network(ssid, password)
    return {"status": "saved" if save_only else "connected", "ssid": ssid, "password_from": "supplied", "vault_entry": outcome["entry"], "vault": outcome["change"]}


def join_strongest_saved() -> WifiReceipt:
    saved = read_saved_networks()
    if len(saved) == 0:
        raise RuntimeError("No Wi-Fi network is saved in the vault yet. Add --save when joining one, or store one ahead of time with --ssid NAME --save-only.")
    console.print("\n[blue]📡 Looking for a saved network in range...[/blue]")
    in_range = [(network, entry) for network in wifi_conn.get_available_networks() for entry in saved if entry["ssid"] == network["ssid"]]
    if len(in_range) == 0:
        raise RuntimeError(f"""None of the saved networks is in range: {", ".join(sorted({entry["ssid"] for entry in saved}))}.""")
    entry = max(in_range, key=lambda pair: int(found.group()) if (found := _SIGNAL_NUMBER.match(pair[0]["signal"])) is not None else _UNKNOWN_SIGNAL)[1]
    wifi_conn.connect_to_new_network(entry["ssid"], entry["password"])
    return {"status": "connected", "ssid": entry["ssid"], "password_from": "vault", "vault_entry": entry["entry"], "vault": "unchanged"}


def join_picked(save: bool) -> WifiReceipt | None:
    require_interactive("WiFi network selection; pass --ssid")
    saved_ssids = {network["ssid"] for network in read_saved_networks()}
    console.print("\n[blue]📡 Scanning for available WiFi networks...[/blue]")
    networks = wifi_conn.get_available_networks()
    if len(networks) == 0:
        raise RuntimeError("No visible WiFi networks were reported")
    ssid_by_label: dict[str, str] = {
        f"""{network["ssid"]}  ({network["signal"]}){"  ✓ saved" if network["ssid"] in saved_ssids else ""}""": network["ssid"] for network in networks
    }
    label = choose_from_options(options=list(ssid_by_label), msg="Select a WiFi network", multi=False, tv=True)
    if label is None:
        return None
    console.print(f"\n[blue]Selected network: {ssid_by_label[label]}[/blue]")
    return join_named(ssid_by_label[label], password_file=None, password_env=None, save=save, save_only=False, offer_to_keep=True)


def describe_receipt(receipt: WifiReceipt) -> str:
    ssid, entry = receipt["ssid"], receipt["vault_entry"]
    match receipt["vault"]:
        case "added":
            kept = f"""saved to the vault as '{entry}'"""
        case "replaced":
            kept = f"""password replaced in vault entry '{entry}'"""
        case "unchanged":
            kept = "password not kept; add --save to keep it in the vault"
    if receipt["status"] == "saved":
        return f"""{ssid} was not joined: {kept}."""
    if receipt["password_from"] == "vault":
        return f"""Connected to {ssid} with the password from vault entry '{entry}'."""
    return f"""Connected to {ssid}: {kept}."""
