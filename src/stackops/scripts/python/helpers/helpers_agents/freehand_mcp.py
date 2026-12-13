import json
from pathlib import Path
import re
from typing import cast

from stackops.scripts.python.helpers.helpers_agents.freehand_settings import read_freehand_settings
from stackops.scripts.python.helpers.helpers_agents.mcp_types import ResolvedMcpServer


def write_freehand_mcp_config(*, path: Path, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    root = read_freehand_settings(path=path)
    raw_servers = root.get("mcp_servers")
    if raw_servers is None:
        raw_servers = {}
        root["mcp_servers"] = raw_servers
    if not isinstance(raw_servers, dict):
        raise ValueError(f"""Freehand setting 'mcp_servers' must be a JSON object: {path}""")
    servers = cast(dict[str, object], raw_servers)
    for resolved_server in resolved_servers:
        name = resolved_server["name"]
        definition = resolved_server["definition"]
        if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", name) is None:
            raise ValueError(f"""Freehand MCP server names must start with a letter or digit and contain only letters, digits, '_', '.' or '-': {name}""")
        if not definition["enabled"]:
            raise ValueError(f"""Freehand has no per-server enabled flag; refusing to install disabled MCP server '{name}'""")
        entry: dict[str, object]
        if definition["transport"] == "stdio":
            command = definition["command"]
            if command is None:
                raise ValueError(f"""Resolved MCP server '{name}' is missing a command""")
            entry = {"command": command, "args": list(definition["args"])}
            if definition["env"]:
                entry["env"] = dict(definition["env"])
            if definition["cwd"] is not None:
                entry["cwd"] = definition["cwd"]
        else:
            url = definition["url"]
            if url is None:
                raise ValueError(f"""Resolved MCP server '{name}' is missing a URL""")
            entry = {"url": url}
            if definition["headers"]:
                entry["headers"] = dict(definition["headers"])
        servers[name] = entry
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(root, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
