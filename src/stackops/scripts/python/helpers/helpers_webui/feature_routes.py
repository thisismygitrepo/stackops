from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_webui.cloud_copy_routes import cloud_copy_routes
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_routes import cloud_mount_routes
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_routes import cloud_sync_routes
from stackops.scripts.python.helpers.helpers_webui.cloud_transfer_routes import cloud_transfer_routes
from stackops.scripts.python.helpers.helpers_webui.dotfiles_routes import dotfiles_routes
from stackops.scripts.python.helpers.helpers_webui.machine_autostart_routes import machine_autostart_routes
from stackops.scripts.python.helpers.helpers_webui.machine_devices_routes import machine_devices_routes
from stackops.scripts.python.helpers.helpers_webui.machine_environment_routes import machine_environment_routes
from stackops.scripts.python.helpers.helpers_webui.machine_mount_routes import machine_mount_routes
from stackops.scripts.python.helpers.helpers_webui.machine_processes_routes import machine_processes_routes
from stackops.scripts.python.helpers.helpers_webui.machine_update_routes import machine_update_routes
from stackops.scripts.python.helpers.helpers_webui.machine_windows_routes import machine_windows_routes
from stackops.scripts.python.helpers.helpers_webui.network_routes import network_routes
from stackops.scripts.python.helpers.helpers_webui.network_share_routes import network_share_routes
from stackops.scripts.python.helpers.helpers_webui.path_picker_routes import path_picker_routes
from stackops.scripts.python.helpers.helpers_webui.security_routes import security_routes
from stackops.scripts.python.helpers.helpers_webui.settings_routes import settings_routes
from stackops.scripts.python.helpers.helpers_webui.terminal_ghostty_routes import terminal_ghostty_routes
from stackops.scripts.python.helpers.helpers_webui.terminal_layouts_routes import terminal_layouts_routes
from stackops.scripts.python.helpers.helpers_webui.terminal_multiplexer_routes import terminal_multiplexer_routes
from stackops.scripts.python.helpers.helpers_webui.terminal_shell_profile_routes import terminal_shell_profile_routes
from stackops.scripts.python.helpers.helpers_webui.terminal_starship_routes import terminal_starship_routes
from stackops.scripts.python.helpers.helpers_webui.terminal_wezterm_routes import terminal_wezterm_routes
from stackops.scripts.python.helpers.helpers_webui.software_activity_routes import software_activity_routes
from stackops.scripts.python.helpers.helpers_webui.projects_routes import projects_routes
from stackops.scripts.python.helpers.helpers_webui.terminal_looks_routes import terminal_looks_routes
from stackops.scripts.python.helpers.helpers_webui.network_tools_routes import network_tools_routes
from stackops.scripts.python.helpers.helpers_webui.network_upkeep_routes import network_upkeep_routes
from stackops.scripts.python.helpers.helpers_webui.machine_install_routes import machine_install_routes
from stackops.scripts.python.helpers.helpers_webui.stackops_explore_routes import stackops_explore_routes
from stackops.scripts.python.helpers.helpers_webui.stackops_guide_routes import stackops_guide_routes
from stackops.scripts.python.helpers.helpers_webui.stackops_maintain_routes import stackops_maintain_routes
from stackops.scripts.python.helpers.helpers_webui.server_restart_routes import server_restart_routes
from stackops.scripts.python.helpers.helpers_webui.agents_fleet_routes import agents_fleet_routes
from stackops.scripts.python.helpers.helpers_webui.sudo_prompt_routes import sudo_prompt_routes
from stackops.scripts.python.helpers.helpers_webui.stackops_check_routes import stackops_check_routes


# What the app view's purpose-built views read and change beyond what their commands print (`web_assets/app/scripts/features.js` lists the views).
# Each view keeps its routes in a module of its own, all of them under its own address: /api/terminal/<view>/ or /api/machine/<view>/.
def feature_routes() -> list[Route]:
    return [
        *terminal_multiplexer_routes(),
        *terminal_shell_profile_routes(),
        *terminal_starship_routes(),
        *terminal_wezterm_routes(),
        *terminal_ghostty_routes(),
        *terminal_layouts_routes(),
        *machine_processes_routes(),
        *machine_autostart_routes(),
        *machine_devices_routes(),
        *machine_mount_routes(),
        *machine_windows_routes(),
        *machine_update_routes(),
        *machine_environment_routes(),
        *settings_routes(),
        *dotfiles_routes(),
        *network_routes(),
        *network_share_routes(),
        *security_routes(),
        *path_picker_routes(),
        *cloud_copy_routes(),
        *cloud_mount_routes(),
        *cloud_sync_routes(),
        *cloud_transfer_routes(),
        *software_activity_routes(),
        *projects_routes(),
        *terminal_looks_routes(),
        *network_tools_routes(),
        *network_upkeep_routes(),
        *machine_install_routes(),
        *stackops_explore_routes(),
        *stackops_guide_routes(),
        *stackops_maintain_routes(),
        *server_restart_routes(),
        *agents_fleet_routes(),
        *sudo_prompt_routes(),
        *stackops_check_routes(),
    ]
