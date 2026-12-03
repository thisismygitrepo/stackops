import json
import re
import subprocess
from typing import Final, TypedDict, cast

from stackops.scripts.python.helpers.helpers_network.wifi_conn_platforms.common import (
    WifiNetwork,
    console,
    deduplicate_networks,
    describe_command_failure,
    render_networks_table,
    run_text_command,
)

_ADAPTER_PATTERN: Final[re.Pattern[str]] = re.compile(r"Hardware Port: (?:Wi-Fi|AirPort)\nDevice: (\S+)")
_HIDDEN_NAME: Final[str] = "<redacted>"
# macOS removed the `airport` tool, so the scan asks CoreWLAN through the JavaScript bridge that ships with the system.
_SCAN_SCRIPT: Final[str] = """
ObjC.import('CoreWLAN');
function run() {
    const answer = {problem: '', hidden: 0, networks: []};
    const adapter = $.CWWiFiClient.sharedWiFiClient.interface;
    if (adapter.isNil()) { return JSON.stringify({...answer, problem: 'This Mac has no Wi-Fi adapter'}); }
    if (!adapter.powerOn) { return JSON.stringify({...answer, problem: 'Wi-Fi is turned off'}); }
    const failure = $();
    const found = adapter.scanForNetworksWithSSIDError($(), failure);
    if (found.isNil()) { return JSON.stringify({...answer, problem: ObjC.unwrap(failure.localizedDescription)}); }
    const seen = ObjC.unwrap(found.allObjects);
    const named = seen.filter(network => !network.ssid.isNil());
    return JSON.stringify({
        ...answer, hidden: seen.length - named.length,
        networks: named.map(network => ({ssid: ObjC.unwrap(network.ssid), rssi: Number(network.rssiValue)})),
    });
}
"""


class _ScannedNetwork(TypedDict):
    ssid: str
    rssi: int


class _ScanAnswer(TypedDict):
    problem: str
    hidden: int
    networks: list[_ScannedNetwork]


def _find_adapter() -> str:
    ports = run_text_command(["networksetup", "-listallhardwareports"], check=True).stdout
    found = _ADAPTER_PATTERN.search(ports)
    if found is None:
        raise RuntimeError("This Mac has no Wi-Fi adapter")
    return found.group(1)


# `networksetup` exits with 0 whether or not the join worked: it is silent on success and prints the reason on failure.
def _join(ssid: str, password: str | None) -> None:
    try:
        command = ["networksetup", "-setairportnetwork", _find_adapter(), ssid]
        result = run_text_command(command if password is None else [*command, password], check=True)
    except subprocess.CalledProcessError as error:
        raise RuntimeError(f"WiFi connection failed with {describe_command_failure(error)}") from None
    problem = " ".join(result.stdout.split())
    if problem != "":
        raise RuntimeError(f"WiFi connection failed: {problem}")
    console.print("[green]✅ Connected successfully![/green]\n")


def get_available_networks() -> list[WifiNetwork]:
    try:
        result = run_text_command(["osascript", "-l", "JavaScript", "-e", _SCAN_SCRIPT], check=True)
    except subprocess.CalledProcessError as error:
        raise RuntimeError(f"WiFi scan failed with {describe_command_failure(error)}") from None
    answer = cast(_ScanAnswer, json.loads(result.stdout))
    if answer["problem"] != "":
        raise RuntimeError(f"WiFi scan failed: {answer['problem']}")
    if len(answer["networks"]) == 0 and answer["hidden"] > 0:
        raise RuntimeError(
            f"WiFi scan found {answer['hidden']} networks, but macOS hid their names. "
            "Allow your terminal under System Settings > Privacy & Security > Location Services, then scan again."
        )
    strongest_first = sorted(answer["networks"], key=lambda network: network["rssi"], reverse=True)
    return deduplicate_networks([{"ssid": network["ssid"], "signal": f"{network['rssi']} dBm"} for network in strongest_first])


def connect(name: str, ssid: str) -> None:
    console.print(f"\n[blue]🌐 Connecting to network: {name} (SSID: {ssid})[/blue]")
    _join(ssid, None)


def connect_to_new_network(ssid: str, password: str) -> None:
    console.print(f"\n[blue]🌐 Connecting to network: {ssid}[/blue]")
    _join(ssid, password)


def display_available_networks() -> None:
    console.print("\n[blue]📡 Scanning for available networks...[/blue]")
    networks = get_available_networks()
    if len(networks) == 0:
        console.print("[yellow]⚠️  No visible WiFi networks were reported[/yellow]")
        return
    render_networks_table(networks, title="Available WiFi Networks")
    console.print("[green]✅ Network scan completed![/green]\n")


def get_current_wifi_name() -> str:
    console.print("\n[blue]🔍 Checking current WiFi connection...[/blue]")
    summary = run_text_command(["ipconfig", "getsummary", _find_adapter()], check=True).stdout
    facts = {key.strip(): value.strip() for key, _, value in (line.partition(" : ") for line in summary.splitlines()) if value != ""}
    if facts.get("LinkStatusActive") != "TRUE" or "SSID" not in facts:
        console.print("[yellow]⚠️  Not connected to WiFi[/yellow]\n")
        return "Not connected to WiFi"
    if facts["SSID"] == _HIDDEN_NAME:
        console.print("[yellow]⚠️  Connected to WiFi, but macOS hides the network's name[/yellow]\n")
        return "Connected, name hidden by macOS"
    console.print(f"[green]✅ Connected to: {facts['SSID']}[/green]\n")
    return facts["SSID"]


def create_new_connection(name: str, ssid: str, password: str) -> None:
    del name
    del ssid
    del password
    error = RuntimeError("WiFi profile creation is not implemented for macOS")
    console.print(f"[red]❌ {error}[/red]")
    raise error
