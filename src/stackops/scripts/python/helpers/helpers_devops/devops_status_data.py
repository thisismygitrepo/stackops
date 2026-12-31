from dataclasses import asdict, dataclass
from typing import assert_never, cast

from rich.console import Group, RenderableType
from rich.panel import Panel
from rich.text import Text

from stackops.scripts.python.helpers.helpers_devops.devops_status_apps import check_important_tools, render_tools_status
from stackops.scripts.python.helpers.helpers_devops.devops_status_backup import check_backup_config, render_backup_status
from stackops.scripts.python.helpers.helpers_devops.devops_status_checks import (
    check_shell_profile_status,
    check_ssh_status,
)
from stackops.scripts.python.helpers.helpers_devops.devops_status_config import check_config_files_status, render_config_files_status
from stackops.scripts.python.helpers.helpers_devops.devops_status_constants import STATUS_TITLES, StatusLevel, StatusSection
from stackops.scripts.python.helpers.helpers_devops.devops_status_display import (
    render_shell_status,
    render_ssh_status,
    render_system_info,
)
from stackops.scripts.python.helpers.helpers_devops.devops_status_repos import check_repos_status, render_repos_status
from stackops.scripts.python.helpers.helpers_devops.devops_status_managed import check_managed_files_status, render_managed_files_status


@dataclass(frozen=True)
class StatusSnapshot:
    summary: str
    level: StatusLevel
    content: RenderableType
    details: dict[str, object]


def _collect_config_status() -> StatusSnapshot:
    managed = check_managed_files_status()
    valid = sum(item.state == "Valid" for item in managed)
    summary = f"""{valid}/{len(managed)} managed files valid"""
    inventory = render_managed_files_status(managed)
    level: StatusLevel = "ready"
    if any(item.state in {"Invalid", "Unreadable"} or not item.schema_present for item in managed):
        level = "error"
    elif valid < len(managed):
        level = "attention"
    try:
        configs = check_config_files_status()
    except Exception as error:
        return StatusSnapshot(
            f"""{summary} · mappings unavailable""", "error",
            Group(inventory, Panel(
                Text(f"""Configuration mappings could not be checked ({type(error).__name__}).""", style="red"),
                title="Configuration mappings", border_style="red",
            )),
            {"managed_files": [asdict(item) for item in managed], "error": type(error).__name__},
        )
    linked = configs["linked"]
    total = configs["count"]
    if level == "ready" and (linked != total or not total):
        level = "attention"
    return StatusSnapshot(
        f"""{summary} · {linked}/{total} mappings configured""", level,
        Group(inventory, render_config_files_status(configs)),
        {"managed_files": [asdict(item) for item in managed], "mappings": configs},
    )


def collect_status_section(section: StatusSection) -> StatusSnapshot:
    level: StatusLevel
    try:
        match section:
            case "system":
                from stackops.utils.machine.specs import get_machine_specs

                info = get_machine_specs()
                summary = f"""{info['system']} · {info['machine']}"""
                return StatusSnapshot(summary, "ready", render_system_info(cast(dict[str, str], info)), dict(info))
            case "shell":
                shell = check_shell_profile_status()
                if shell["configured"]:
                    summary, level = "Configured", "ready"
                else:
                    summary, level = "Not configured", "attention"
                return StatusSnapshot(summary, level, render_shell_status(shell), dict(shell))
            case "repos":
                repos = check_repos_status()
                attention = sum(repository.local.state not in {"Clean", "Bare"} for repository in repos.repositories)
                count = len(repos.repositories)
                noun = "repository" if count == 1 else "repositories"
                summary = f"""{count} {noun} · {attention} need attention""" if count else "No repositories registered"
                return StatusSnapshot(summary, "attention" if attention or not repos.repositories else "ready", render_repos_status(repos), cast(dict[str, object], asdict(repos)))
            case "ssh":
                ssh = check_ssh_status()
                complete = ssh["ssh_dir_exists"] and ssh["config_exists"] and bool(ssh["keys"]) and all(key["private_exists"] for key in ssh["keys"])
                summary = f"""{len(ssh['keys'])} public {'key' if len(ssh['keys']) == 1 else 'keys'} · {'Config found' if ssh['config_exists'] else 'No config'}""" if ssh["ssh_dir_exists"] else "No SSH directory"
                return StatusSnapshot(summary, "ready" if complete else "attention", render_ssh_status(ssh), dict(ssh))
            case "configs":
                return _collect_config_status()
            case "apps":
                tools = check_important_tools()
                unique = {name: installed for group in tools.values() for name, installed in group.items()}
                installed = sum(unique.values())
                summary = f"""{installed} installed · {len(unique)} in catalog"""
                return StatusSnapshot(summary, "ready", render_tools_status(tools), dict(tools))
            case "backup":
                backup = check_backup_config()
                count = backup["backup_items_count"]
                noun = "item" if count == 1 else "items"
                if not count:
                    summary, level = "No registered backup items", "attention"
                elif backup["cloud_selection_required"]:
                    summary, level = f"""{count} backup {noun} · cloud selection required""", "attention"
                else:
                    summary, level = f"""{count} backup {noun}""", "ready"
                return StatusSnapshot(summary, level, render_backup_status(backup), dict(backup))
            case _:
                assert_never(section)
    except Exception as error:
        return StatusSnapshot(
            "Check failed", "error",
            Panel(Text(str(error), style="red"), title=STATUS_TITLES[section], border_style="red"),
            {"error": type(error).__name__},
        )
