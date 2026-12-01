import ipaddress
import re
import shutil
from typing import Literal, cast

from stackops.scripts.python.helpers.helpers_webui.network_constants import WARP_COMMAND, WARP_STATUS_SECONDS
from stackops.scripts.python.helpers.helpers_webui.network_system import read_tool
from stackops.scripts.python.helpers.helpers_webui.network_tools_constants import TYPED_TEXT_LIMIT, WARP_LIST_ARGUMENTS
from stackops.scripts.python.helpers.helpers_webui.network_tools_model import AddressCheck, AddressVerdict, CheckedAddress, Exclusion, ExclusionKind, Exclusions, ToolsProblem

type Network = ipaddress.IPv4Network | ipaddress.IPv6Network
type Address = ipaddress.IPv4Address | ipaddress.IPv6Address

HOST_NAME = re.compile(r"(?=.*[A-Za-z])[A-Za-z0-9.-]+")
WORD_EDGES = ",;\"'[](){}"
HOME_RANGES: tuple[Network, ...] = tuple(ipaddress.ip_network(text) for text in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7"))


# What kind of range it is. Python files loopback, link-local, documentation and reserved blocks under "private" too, so the ranges homes and
# offices use are named here, and whatever else the internet does not route is left as special.
def _kind_of(network: Network) -> ExclusionKind:
    if network.is_loopback or network.is_link_local:
        return "local"
    if network.is_multicast or network.is_reserved or network.is_unspecified:
        return "special"
    if any(network.network_address in home and network.broadcast_address in home for home in HOME_RANGES):
        return "private"
    return "public" if network.is_global else "special"


# A single address is written without its /32 or /128, the way a person types it.
def _text_of(network: Network) -> str:
    return str(network.network_address) if network.prefixlen == network.max_prefixlen else str(network)


# WARP's list as `warp-cli` prints it. The layout differs between versions of WARP, so nothing is assumed about it beyond this: a line
# that holds an address or a range is an entry, and a heading that speaks of including says the list is one of what goes through WARP.
def parse_exclusions(text: str) -> tuple[Literal["exclude", "include"], list[Network]]:
    mode: Literal["exclude", "include"] = "exclude"
    networks: list[Network] = []
    for line in text.splitlines():
        found: Network | None = None
        for word in line.split():
            try:
                found = ipaddress.ip_network(word.strip(WORD_EDGES), strict=False)
            except ValueError:
                continue
            break
        if found is not None:
            networks.append(found)
        elif "includ" in line.casefold() and "exclud" not in line.casefold():
            mode = "include"
    return mode, list(dict.fromkeys(networks))


# The addresses WARP keeps out, asked from `warp-cli`, which only reads its own settings for this. A WARP that does not answer in time
# leaves the list unread; the page then still takes new addresses.
def read_exclusions() -> Exclusions:
    answer: Exclusions = {"installed": shutil.which(WARP_COMMAND) is not None, "listed": False, "mode": "exclude", "entries": []}
    if not answer["installed"]:
        return answer
    printed = read_tool([WARP_COMMAND, *WARP_LIST_ARGUMENTS], WARP_STATUS_SECONDS)
    if printed is None:
        return answer
    mode, networks = parse_exclusions(printed)
    entries: list[Exclusion] = [
        {
            "text": _text_of(network),
            "single": network.prefixlen == network.max_prefixlen,
            "family": network.version,
            "prefix": network.prefixlen,
            "count": network.num_addresses if network.version == 4 else None,
            "kind": _kind_of(network),
        }
        for network in networks
    ]
    return {**answer, "listed": True, "mode": mode, "entries": entries}


def _verdict_of(word: str, purpose: str, listed: list[Network], seen: set[Address]) -> tuple[AddressVerdict, Address | None, str]:
    try:
        # The parser the exclusion command itself checks each address with.
        address = ipaddress.ip_address(word)
    except ValueError:
        try:
            ipaddress.ip_network(word, strict=False)
        except ValueError:
            return ("name" if HOST_NAME.fullmatch(word) is not None else "invalid"), None, ""
        return "range", None, ""
    if address in seen:
        return "repeated", address, ""
    if purpose == "target":
        return ("new" if address.is_global else "private"), address, ""
    covering = next((network for network in listed if address in network), None)
    return ("new" if covering is None else "covered"), address, ("" if covering is None else _text_of(covering))


# What was typed into one of the WARP page's address boxes, word by word, before anything runs. `purpose` is "exclude" for addresses to
# keep out of WARP, checked against `listed` (what WARP keeps out already), and "target" for public addresses to stop at.
def check_addresses(body: object) -> AddressCheck | ToolsProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    text, purpose, given = payload.get("text"), payload.get("purpose"), payload.get("listed")
    if not isinstance(text, str) or len(text) > TYPED_TEXT_LIMIT or purpose not in ("exclude", "target") or not isinstance(given, list):
        return ToolsProblem(status=400, message="Send `text`, a `purpose` of exclude or target, and `listed`.")
    listed: list[Network] = []
    for item in cast(list[object], given):
        try:
            listed.append(ipaddress.ip_network(str(item), strict=False))
        except ValueError:
            return ToolsProblem(status=400, message=f"""`listed` holds something that is not a range: {item}""")
    entries: list[CheckedAddress] = []
    seen: set[Address] = set()
    for word in re.split(r"[\s,;]+", text.strip()):
        if word == "":
            continue
        verdict, address, by = _verdict_of(word=word, purpose=purpose, listed=listed, seen=seen)
        if address is not None:
            seen.add(address)
        entries.append({"typed": word, "verdict": verdict, "address": "" if address is None else str(address), "by": by})
    return {"entries": entries, "send": [entry["address"] for entry in entries if entry["verdict"] == "new"]}
