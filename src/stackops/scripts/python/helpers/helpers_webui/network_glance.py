from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.network_forwards import read_forwards
from stackops.scripts.python.helpers.helpers_webui.network_ssh_keys import read_allowed_keys
from stackops.scripts.python.helpers.helpers_webui.network_tools_constants import SSH_STANDARD_PORT
from stackops.scripts.python.helpers.helpers_webui.network_tools_model import ToolsProblem
from stackops.scripts.python.helpers.helpers_webui.network_tools_ssh_port import probe_local_port, read_ssh_port
from stackops.scripts.python.helpers.helpers_webui.network_tunnels import find_binary, read_running
from stackops.scripts.python.helpers.helpers_webui.network_warp import WarpStanding, read_warp_overview
from stackops.scripts.python.helpers.helpers_webui.network_wifi import read_platform
from stackops.scripts.python.helpers.helpers_webui.network_wifi_model import WifiCurrent


# One line for each card on the Network page's overview, so the page says how things stand before a card is opened. Everything here is
# read from this machine and takes a fraction of a second together; nothing asks the network.
# `ssh_answers` is whether something on this machine answers on the SSH port: what the SSH page falls back on when its checks cannot be
# read without administrator rights, so the overview's line and that page's headline say the same.
class NetworkGlance(TypedDict):
    keys: int
    ssh_answers: bool
    forwards: int
    wifi: WifiCurrent
    wifi_adapter: bool
    wifi_on: bool
    warp: WarpStanding
    cloudflared: bool
    tunnels_running: int


def read_network_glance() -> NetworkGlance:
    keys, _problem = read_allowed_keys()
    wifi = read_platform()
    knock = probe_local_port(text=str(next(iter(read_ssh_port()["ports"]), SSH_STANDARD_PORT)))
    return {
        "keys": sum(1 for key in keys if key["problem"] == ""),
        "ssh_answers": not isinstance(knock, ToolsProblem) and knock["listening"],
        "forwards": len(read_forwards()),
        "wifi": wifi["current"],
        "wifi_adapter": wifi["adapter"] != "",
        "wifi_on": wifi["radio_on"],
        "warp": read_warp_overview()["standing"],
        "cloudflared": find_binary() != "",
        "tunnels_running": len(read_running()),
    }
