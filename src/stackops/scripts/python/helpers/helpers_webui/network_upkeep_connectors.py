import subprocess
from typing import TypedDict, cast

from stackops.scripts.python.helpers.helpers_devops.cloudflare_tunnel_runtime import inspect_connector_host
from stackops.scripts.python.helpers.helpers_webui.network_constants import CLOUDFLARED_SERVICE_CONFIG
from stackops.scripts.python.helpers.helpers_webui.network_upkeep_model import UpkeepProblem
from stackops.scripts.python.helpers.helpers_webui.other_machines_hosts import read_ssh_hosts


# What one machine that carries a tunnel answered over SSH: the cloudflared it runs, whether its tunnel service is running and whether
# its settings pass cloudflared's own check. `problem` is why it could not be asked, and then the rest says nothing.
class ConnectorCheck(TypedDict):
    host: str
    version: str
    service_active: bool
    settings_valid: bool
    problem: str


# Asks one machine the way `tunnel-status` asks its connectors, through the same helper. It signs in without ever prompting and changes
# nothing there. Only a machine the SSH settings name can be asked, so this route cannot be pointed at anything else.
def check_connector(body: object) -> ConnectorCheck | UpkeepProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    host, binary, service = payload.get("host"), payload.get("cloudflared"), payload.get("service")
    if not isinstance(host, str) or not isinstance(binary, str) or not isinstance(service, str) or binary.strip() == "" or service.strip() == "":
        return UpkeepProblem(status=400, message="Name the machine as `host`, with `cloudflared` and `service`.")
    if not any(known["name"] == host for known in read_ssh_hosts()):
        return UpkeepProblem(status=400, message=f"""{host} is not a machine your SSH settings name.""")
    unanswered: ConnectorCheck = {"host": host, "version": "", "service_active": False, "settings_valid": False, "problem": ""}
    try:
        status = inspect_connector_host(host=host, hostnames=(), cloudflared_binary=binary.strip(), config_path=CLOUDFLARED_SERVICE_CONFIG, service_name=service.strip())
    except subprocess.TimeoutExpired:
        return {**unanswered, "problem": f"""{host} did not answer in time."""}
    except (OSError, RuntimeError, ValueError) as error:
        said = " ".join(str(error).split()).removeprefix(f"""Reading cloudflared version on {host} failed: """)
        if "No such file or directory" in said or "command not found" in said:
            said = f"""There is no cloudflared at {binary.strip()} on {host}. If it is somewhere else there, say where under the options."""
        return {**unanswered, "problem": said}
    return {"host": host, "version": status.version, "service_active": status.service_active, "settings_valid": status.config_valid, "problem": ""}
