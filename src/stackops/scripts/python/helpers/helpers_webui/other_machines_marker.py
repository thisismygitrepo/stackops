import base64
import binascii
import json
import os
import re
from collections.abc import Mapping
from typing import TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.constants import MACHINE_HOME_ADDRESS_PATTERN, MACHINE_OPENED_FROM_VARIABLE


class MachineSummary(TypedDict):
    name: str
    user: str
    platform: str


# What a web UI opened from another machine's page knows about where it came from: that machine's name, the address its server has in the
# person's browser, the name this machine goes by in that machine's SSH config, and how long it keeps running with no page open and no task
# running. The latest machine to connect sets all four.
class OpenedFrom(TypedDict):
    name: str
    address: str
    machine: str
    idle_stop_seconds: float


# What the opening machine sends with `stackops webui --opened-from`: who it is, and the port the web UI here should listen on.
class LinkRequest(TypedDict):
    opened_from: OpenedFrom
    port: int


# Letters, digits, - and _ only, so the text needs no quoting in any shell it passes through: sh, cmd or PowerShell.
def encode_marker(fields: Mapping[str, object]) -> str:
    return base64.urlsafe_b64encode(json.dumps(fields).encode()).decode().rstrip("=")


def decode_marker(text: str) -> dict[str, object]:
    try:
        fields: object = json.loads(base64.urlsafe_b64decode(text + "=" * (-len(text) % 4)))
    except (binascii.Error, ValueError) as error:
        raise ValueError(f"""The text is not a marker made by the machine switcher: {error}""") from error
    if not isinstance(fields, dict):
        raise ValueError("The marker does not hold named fields.")
    return cast(dict[str, object], fields)


def check_opened_from(fields: object) -> OpenedFrom:
    values = cast(dict[str, object], fields) if isinstance(fields, dict) else {}
    name, address, machine, idle = values.get("name"), values.get("address"), values.get("machine"), values.get("idle_stop_seconds")
    # The address becomes a link on the page, so only a plain web address passes.
    if not (isinstance(name, str) and isinstance(address, str) and isinstance(machine, str)) or re.fullmatch(MACHINE_HOME_ADDRESS_PATTERN, address) is None:
        raise ValueError("The marker does not hold a machine name and a web UI address.")
    if isinstance(idle, bool) or not isinstance(idle, (int, float)) or idle <= 0:
        raise ValueError("The marker does not say how long the web UI keeps running when nothing uses it.")
    return {"name": name, "address": address, "machine": machine, "idle_stop_seconds": float(idle)}


def read_link_request(marker: str) -> LinkRequest:
    fields = decode_marker(marker)
    port = fields.get("port")
    if isinstance(port, bool) or not isinstance(port, int) or not 0 < port < 65536:
        raise ValueError("The marker does not hold the port for the web UI.")
    return {"opened_from": check_opened_from(fields.get("opened_from")), "port": port}


def read_opened_from() -> OpenedFrom | None:
    # Taken out of the environment, so the commands this server runs do not carry it on.
    text = os.environ.pop(MACHINE_OPENED_FROM_VARIABLE, "")
    if text == "":
        return None
    return check_opened_from(decode_marker(text))
