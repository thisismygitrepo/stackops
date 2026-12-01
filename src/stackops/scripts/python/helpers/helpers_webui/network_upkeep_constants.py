from typing import Final

# What the reinstall command works with (`cli_cloudflare.reinstall_tunnel_service`): the settings file it installs the service from, in the
# home folder of whoever runs it. It names `config.yml` and nothing else.
REINSTALL_HOME_SETTINGS: Final[str] = "config.yml"
# The settings key that names a tunnel's credentials file. cloudflared refuses to install a service from a file without it.
CREDENTIALS_KEY: Final[str] = "credentials-file"

SYSTEMD_READ_PROPERTIES: Final[str] = "LoadState,ActiveState,UnitFileState,MainPID,FragmentPath"
SYSTEMD_STARTS_STATES: Final[frozenset[str]] = frozenset({"enabled", "enabled-runtime", "static"})
# Where cloudflared puts its service on a Mac: for the whole machine when it was installed as the administrator, or for one account.
LAUNCHD_DAEMON: Final[str] = "/Library/LaunchDaemons/com.cloudflare.cloudflared.plist"
LAUNCHD_AGENT: Final[str] = "Library/LaunchAgents/com.cloudflare.cloudflared.plist"
# Where a service that was started without a settings file of its own looks for one, after the home folder of the account it runs as.
SHARED_SETTINGS: Final[tuple[str, ...]] = ("/etc/cloudflared/config.yml", "/usr/local/etc/cloudflared/config.yml")
SERVICE_PROCESS_NAMES: Final[frozenset[str]] = frozenset({"cloudflared"})
SERVICE_READ_SECONDS: Final[float] = 5.0

