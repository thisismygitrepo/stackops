"""Wifi connect

Linux requirements:
- Debian/Ubuntu: sudo apt-get install network-manager
- RHEL/Fedora: sudo dnf install NetworkManager
- Arch Linux: sudo pacman -S --needed networkmanager

Windows requirements:
- Run as Administrator for netsh commands

Usage examples:
  devops network device connect-wifi                    # Join the strongest network in range that is saved in the vault
  devops network device connect-wifi -n HomeWiFi        # Join one network; its password comes from the vault when saved there
  devops network device connect-wifi -n HomeWiFi -s     # Take a new password, join, then keep the network in the vault
  devops network device connect-wifi -n Office -S       # Keep a network and its password in the vault without joining it
  devops network device connect-wifi -i                 # Pick from the scanned list; saved networks need no password
  devops network device connect-wifi -l                 # List the networks in range and mark the saved ones

"""

import platform
from importlib import import_module
from typing import Protocol, cast

from stackops.scripts.python.helpers.helpers_network.wifi_conn_platforms.common import WifiNetwork


class WifiPlatformModule(Protocol):
    def get_available_networks(self) -> list[WifiNetwork]: ...

    def connect(self, name: str, ssid: str) -> None: ...

    def connect_to_new_network(self, ssid: str, password: str) -> None: ...

    def display_available_networks(self) -> None: ...

    def get_current_wifi_name(self) -> str: ...

    def create_new_connection(self, name: str, ssid: str, password: str) -> None: ...


def _get_platform_module() -> WifiPlatformModule:
    module_name: str
    system_name = platform.system()
    if system_name == "Linux":
        module_name = "stackops.scripts.python.helpers.helpers_network.wifi_conn_platforms.linux"
    elif system_name == "Windows":
        module_name = "stackops.scripts.python.helpers.helpers_network.wifi_conn_platforms.windows"
    elif system_name == "Darwin":
        module_name = "stackops.scripts.python.helpers.helpers_network.wifi_conn_platforms.darwin"
    else:
        module_name = "stackops.scripts.python.helpers.helpers_network.wifi_conn_platforms.unsupported"
    return cast(WifiPlatformModule, import_module(module_name))


def get_available_networks() -> list[WifiNetwork]:
    return _get_platform_module().get_available_networks()


def connect(name: str, ssid: str) -> None:
    _get_platform_module().connect(name, ssid)


def connect_to_new_network(ssid: str, password: str) -> None:
    _get_platform_module().connect_to_new_network(ssid, password)


def display_available_networks() -> None:
    _get_platform_module().display_available_networks()


def get_current_wifi_name() -> str:
    return _get_platform_module().get_current_wifi_name()


def create_new_connection(name: str, ssid: str, password: str) -> None:
    _get_platform_module().create_new_connection(name, ssid, password)
