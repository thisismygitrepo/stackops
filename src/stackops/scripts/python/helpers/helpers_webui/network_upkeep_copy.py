import subprocess
from dataclasses import dataclass
from typing import Literal, TypedDict, cast

import yaml

from stackops.scripts.python.helpers.helpers_devops.cloudflare_tunnel_config import merge_ingress_routes
from stackops.scripts.python.helpers.helpers_devops.cloudflare_tunnel_runtime import read_host_file
from stackops.scripts.python.helpers.helpers_webui.network_tunnels import TunnelRoute
from stackops.scripts.python.helpers.helpers_webui.network_upkeep_model import UpkeepProblem
from stackops.scripts.python.helpers.helpers_webui.other_machines_hosts import read_ssh_hosts

# What copying does to one line of the target's routes: a route that was not there, one whose hostname was there with other details, one
# that is there word for word already, and one the copy leaves alone.
type RouteChange = Literal["added", "replaced", "same", "kept"]


# A settings file as it was read, here or on another machine. `host` is empty for this machine.
@dataclass(frozen=True, slots=True)
class SettingsText:
    host: str
    path: str
    text: str


# The routes one settings file publishes. `catch_all` is the service of its last rule, the one that answers whatever matched nothing
# else, or empty when the file has no such rule.
class SettingsRoutes(TypedDict):
    host: str
    path: str
    tunnel: str
    routes: list[TunnelRoute]
    catch_all: str


class PlannedRoute(TypedDict):
    hostname: str
    path: str
    service: str
    change: RouteChange
    was: str


# The target's routes as they would stand after the copy, in the file's order, with what the copy does to each.
class CopyPreview(TypedDict):
    source_tunnel: str
    target_tunnel: str
    routes: list[PlannedRoute]


# Reads a settings file the way `sync-routes` reads it: `cat` here, or over SSH without ever prompting. Only a machine the SSH settings
# name can be asked. The text stays on the server; the page gets the routes read out of it.
def read_settings_text(host: object, path: object) -> SettingsText | UpkeepProblem:
    if not isinstance(host, str) or not isinstance(path, str) or path.strip() == "":
        return UpkeepProblem(status=400, message="Name the machine as `host`, empty for this one, and its settings file as `path`.")
    if host != "" and not any(known["name"] == host for known in read_ssh_hosts()):
        return UpkeepProblem(status=400, message=f"""{host} is not a machine your SSH settings name.""")
    where = host or "this machine"
    file = path.strip()
    try:
        text = read_host_file(host or None, file)
    except subprocess.TimeoutExpired:
        return UpkeepProblem(status=504, message=f"""{where} did not answer in time.""")
    except (OSError, RuntimeError, ValueError) as error:
        said = " ".join(str(error).split()).removeprefix(f"""Reading {file} failed: """)
        if "No such file or directory" in said:
            return UpkeepProblem(status=404, message=f"""There is no {file} on {where}.""")
        if f"""{file}: Permission denied""" in said:
            return UpkeepProblem(status=403, message=f"""Only an administrator can read {file} on {where}, so its routes cannot be read or copied from here.""")
        return UpkeepProblem(status=502, message=said)
    return SettingsText(host=host, path=file, text=text)


def parse_settings(text: str) -> tuple[str, list[dict[str, object]]] | None:
    try:
        loaded: object = yaml.safe_load(text)
    except yaml.YAMLError:
        return None
    if not isinstance(loaded, dict):
        return None
    fields = cast(dict[str, object], loaded)
    listed = fields.get("ingress")
    tunnel = fields.get("tunnel")
    return (tunnel if isinstance(tunnel, str) else ""), [cast(dict[str, object], item) for item in cast(list[object], listed) if isinstance(item, dict)] if isinstance(listed, list) else []


# Why the command's merge refuses a copy, in the words of the page. The merge speaks of the source and target configuration and of
# ingress and catch-all routes (`cloudflare_tunnel_config.merge_ingress_routes`); a refusal that is not one of these is passed on as it is.
def plain_refusal(said: str) -> str:
    if said == "Target configuration must contain exactly one catch-all route.":
        return "The file the routes go to needs exactly one last rule that answers everything else, and it has none or several."
    if said.endswith("has no ingress routes."):
        return f"""The file the routes {"come from" if said.startswith("Source") else "go to"} has no list of routes."""
    if said.startswith("Source configuration is missing routes: "):
        return f"""The file the routes come from no longer publishes {said.removeprefix("Source configuration is missing routes: ")}"""
    if said.startswith("Source configuration contains duplicate hostname "):
        return f"""The file the routes come from names {said.removeprefix("Source configuration contains duplicate hostname ").rstrip(".")} more than once."""
    return said


def route_of(rule: dict[str, object]) -> TunnelRoute:
    return {"hostname": str(rule.get("hostname") or ""), "path": str(rule.get("path") or ""), "service": str(rule.get("service") or "")}


def read_settings_routes(body: object) -> SettingsRoutes | UpkeepProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    read = read_settings_text(host=payload.get("host"), path=payload.get("path"))
    if isinstance(read, UpkeepProblem):
        return read
    parsed = parse_settings(text=read.text)
    if parsed is None:
        return UpkeepProblem(status=422, message=f"""{read.path} on {read.host or "this machine"} cannot be read as cloudflared settings.""")
    routes = [route_of(rule=rule) for rule in parsed[1]]
    return {
        "host": read.host, "path": read.path, "tunnel": parsed[0],
        "routes": [route for route in routes if route["hostname"] != ""],
        "catch_all": next((route["service"] for route in routes if route["hostname"] == ""), ""),
    }


# What `sync-routes` would write, without writing it: both files are read as the command reads them and merged by the command's own
# merge, so a copy it would refuse is refused here with the same words.
def preview_copy(body: object) -> CopyPreview | UpkeepProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    listed = payload.get("hostnames")
    names = [name for name in cast(list[object], listed) if isinstance(name, str)] if isinstance(listed, list) else []
    if len(names) == 0 or len(names) != len(cast(list[object], listed)):
        return UpkeepProblem(status=400, message="Name the routes to copy as `hostnames`.")
    source = read_settings_text(host=payload.get("source_host"), path=payload.get("source_config"))
    if isinstance(source, UpkeepProblem):
        return source
    target = read_settings_text(host=payload.get("target_host"), path=payload.get("target_config"))
    if isinstance(target, UpkeepProblem):
        return target
    if (source.host, source.path) == (target.host, target.path):
        return UpkeepProblem(status=400, message="The routes would be copied onto the file they come from. Pick another machine or another file.")
    before, origin = parse_settings(text=target.text), parse_settings(text=source.text)
    for read, parsed in ((source, origin), (target, before)):
        if parsed is None:
            return UpkeepProblem(status=422, message=f"""{read.path} on {read.host or "this machine"} cannot be read as cloudflared settings, so the copy would fail.""")
    try:
        merged = merge_ingress_routes(source_text=source.text, target_text=target.text, hostnames=tuple(names))
    except ValueError as error:
        return UpkeepProblem(status=409, message=f"""The copy would be refused. {plain_refusal(said=str(error))}""")
    after = parse_settings(text=merged)
    if before is None or after is None or origin is None:
        return UpkeepProblem(status=422, message="What the copy would write cannot be read back as cloudflared settings.")
    old = {str(rule["hostname"]): rule for rule in before[1] if rule.get("hostname")}
    routes: list[PlannedRoute] = []
    for rule in after[1]:
        route = route_of(rule=rule)
        previous = old.get(route["hostname"])
        change: RouteChange = "kept" if route["hostname"] not in names else "added" if previous is None else "same" if previous == rule else "replaced"
        routes.append({**route, "change": change, "was": str(previous.get("service") or "") if previous is not None and change == "replaced" else ""})
    return {"source_tunnel": origin[0], "target_tunnel": before[0], "routes": routes}
