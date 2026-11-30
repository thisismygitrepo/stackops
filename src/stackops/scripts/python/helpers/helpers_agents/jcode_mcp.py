import json
from pathlib import Path
from typing import cast

from stackops.scripts.python.helpers.helpers_agents.mcp_types import ResolvedMcpServer


def write_jcode_mcp_config(*, path: Path, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    root: dict[str, object] = {}
    if path.is_file() and path.read_text(encoding="utf-8").strip():
        parsed: object = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(parsed, dict):
            raise ValueError(f"""jcode MCP configuration must contain a JSON object: {path}""")
        root = cast(dict[str, object], parsed)
    # jcode reads one server map under either key and rejects a file that has both.
    servers_key = "servers" if "servers" in root else "mcpServers"
    raw_servers = root.get(servers_key)
    if raw_servers is None:
        raw_servers = {}
        root[servers_key] = raw_servers
    if not isinstance(raw_servers, dict):
        raise ValueError(f"""jcode MCP configuration field '{servers_key}' must be a JSON object: {path}""")
    servers = cast(dict[str, object], raw_servers)
    for resolved_server in resolved_servers:
        name = resolved_server["name"]
        definition = resolved_server["definition"]
        if definition["cwd"] is not None:
            raise ValueError(f"""jcode MCP server '{name}' does not support cwd""")
        entry: dict[str, object] = {"enabled": definition["enabled"]}
        if definition["transport"] == "stdio":
            command = definition["command"]
            if command is None:
                raise ValueError(f"""Resolved MCP server '{name}' is missing a command""")
            entry["command"] = command
            entry["args"] = list(definition["args"])
            if definition["env"]:
                entry["env"] = dict(definition["env"])
        else:
            url = definition["url"]
            if url is None:
                raise ValueError(f"""Resolved MCP server '{name}' is missing a URL""")
            entry["type"] = "http"
            entry["url"] = url
            if definition["headers"]:
                entry["headers"] = dict(definition["headers"])
        servers[name] = entry
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(root, indent=2) + "\n", encoding="utf-8")
