from typing import Final

# The programs the share commands start, by what they share. A running one is recognised by its name.
FOLDER_TOOLS: Final[tuple[str, ...]] = ("filebrowser", "miniserve", "qrcp", "easy-sharing")
TERMINAL_TOOL: Final[str] = "ttyd"
TUNNEL_TOOL: Final[str] = "ngrok"
TRANSFER_TOOL: Final[str] = "croc"
CODE_NAMES: Final[frozenset[str]] = frozenset({"code", "code-tunnel", "code-insiders", "code-tunnel-insiders"})
# Every program a Share page may need, for "is it installed here".
SHARE_TOOLS: Final[tuple[str, ...]] = (*FOLDER_TOOLS, TERMINAL_TOOL, TUNNEL_TOOL, TRANSFER_TOOL, "gpg", "code", "uvx")
# The commands that start one of those programs and stay to watch it. Asked to stop, such a command also stops what it started.
SHARE_COMMAND_NAMES: Final[frozenset[str]] = frozenset({"share-server", "share-terminal", "vscode-share", "send", "receive"})
TTYD_VALUE_OPTIONS: Final[frozenset[str]] = frozenset(
    {"-p", "--port", "-i", "--interface", "-U", "--socket-owner", "-c", "--credential", "-H", "--auth-header", "-u", "--uid", "-g", "--gid", "-s", "--signal", "-w", "--cwd", "-a", "--url-arg",
     "-t", "--client-option", "-T", "--terminal-type", "-I", "--index", "-b", "--base-path", "-P", "--ping-interval", "-m", "--max-clients", "-C", "--ssl-cert", "-K", "--ssl-key", "-A", "--ssl-ca", "-d", "--debug"}
)
ALL_INTERFACES: Final[frozenset[str]] = frozenset({"", "0.0.0.0", "::", "any"})
NGROK_API: Final[str] = "http://127.0.0.1:4040/api/tunnels"
NGROK_API_SECONDS: Final[float] = 0.5
# How long a stop waits for the command that watches a share to take it down, before the share's own process is ended.
KEEPER_WAIT_SECONDS: Final[float] = 4.0
KEEPER_POLL_SECONDS: Final[float] = 0.1

# A password typed in the page reaches the command through a private file that lives for minutes: under the home folder, readable by the owner only.
SECRET_FOLDER_PARTS: Final[tuple[str, ...]] = (".cache", "stackops", "webui", "share-secrets")
SECRET_KEPT_SECONDS: Final[float] = 600.0
SECRET_LENGTH_LIMIT: Final[int] = 512

SHELL_NAMES: Final[tuple[str, ...]] = ("zsh", "bash", "fish", "nu", "pwsh", "powershell")
ATTACH_COMMANDS: Final[dict[str, str]] = {"tmux": "tmux attach -t {name}", "zellij": "zellij attach {name}"}
