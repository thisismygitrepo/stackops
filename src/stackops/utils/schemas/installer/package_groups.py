
from typing import TypeAlias, Literal
GUI = [
    "brave",
    "chatgpt",
    # "zoomit",
    "wezterm",
    # "mouse-without-borders",
]

# AI/LLM Tools - AI-powered coding and chat assistants
AGENTS = [
    "aider",
    "agent-git",
    "aoe",
    "aichat",
    "copilot",
    "cortex",
    "antigravity",
    "minimax-code",
    "deepseek-harness",
    "crush",
    "opencode",
    "deer-flow",
    "forge",
    "headroom",
    "hermes",
    "mods",
    "oz",
    "q",
    "qodercli",
    "qwen-code",
    "cursor-cli",
    "droid",
    "maki",
    "muse",
    "prime-agent",
    "jcode",
    "freehand",
    "dmux",
    "pi",
    "omp",
    "orca",
    "kilocode",
    "cline",
    "auggie",
    "agent-deck", "beads", "beads_viewer", "gastown",
    # "agenthand",
    # "symphony",
    # "codex",
    # "gorilla",
    # "ollama",
]


# Terminal Emulators & Shells - Terminal applications, emulators, and shell environments
PACKAGES_TERMINAL_EMULATORS = [
    "alacritty",
    "ghostty",
    "wezterm",
    "warp-terminal",
    "vtm",
    "edex-ui",
    "extraterm",
    "nu",
]

# Browsers - Web browsers and terminal browsers
PACKAGES_BROWSERS = [
    "brave",
    "bypass-paywalls-chrome",
    "browsh",
    "carbonyl",
]

# Code Editors & IDEs - Code editing tools
# NOTE: Entries must match the corresponding `appName` in installer_data.yaml for filtering to work.
PACKAGES_CODE_EDITORS = [
    "code",
    "hx",
    "zed",
    # "cursor",
    # "lvim",
]



# Database Tools - Database clients and visualizers
DB_TUIS = [
    "rainfrog",
    "lazysql",
    "dblab",
    "usql",
    "harlequin",
    "sqlit"
]
DB_CLI = [
    "dolt",
    "duckdb",
    "postgresql-client",
    "sqlite3",
    "redis-cli",
]
DB_DESKTOP = [
    "dbgate",
    "dbeaver",
    "sqliteBrowser",
]
DB_WEB = [
    # "pgadmin",
    "pgweb"
    # https://github.com/chartdb/chartdb
]
PACKAGES_DATABASE: list[str] = DB_TUIS + DB_CLI + DB_DESKTOP + DB_WEB


# Media & Entertainment - Music players and media tools
PACKAGES_MEDIA = [
    "ytui-music",  # https://github.com/sudipghimire533/ytui-music
    "youtube-tui",  # https://github.com/Siriusmart/youtube-tui
    "termusic",  # https://github.com/tramhao/termusic
    "rmpc",
    "kronos",
    "OBS Background removal",
]

# File Sharing & Cloud - File sharing, transfer, backup, sync, and QR tools
PACKAGES_FILE_SHARING = [
    "ngrok",
    "devtunnel",
    "cloudflared",
    "forward-cli",
    "ffsend",
    "portal",
    "qrcp",
    "termscp",
    "filebrowser",
    "filebrowser-quantum",
    "openlist",
    "qr",
    "qrscan",
    "sharewifi",
    "easy-sharing",
    "ezshare",
    "restic",
    "syncthing",
    "cloudreve",
    "ots",
]


# Development Tools - Various development utilities
PACKAGES_DEV_UTILS = [
    "devcontainer",
    "rust-analyzer",
    "evcxr",
    "geckodriver",
    "git",
    "m365",
]

# Code Analysis, Git & Docs - Code analysis, statistics, documentation, and Git tools
PACKAGES_CODE_ANALYSIS = [
    "nano",
    "agent-git",
    "lazygit",
    "onefetch",
    "gitcs",
    "lazydocker",
    "hyperfine",
    "kondo",
    "tokei",
    "navi",
    "tealdeer",
    "gitui",
    "delta",
    "gh",
    "watchexec",
    "jq",
]

# Productivity & Utilities - Productivity tools, security, remote access, and terminal enhancements
PACKAGES_PRODUCTIVITY = [
    "espanso",
    "bw",
    "openpomodoro-cli",
    "rustdesk",
    "mermaid-cli",
    "html2markdown",
    "pandoc",
    "patat",
    "marp",
    "presenterm",
    "glow",
    "gum",
]


TERMINAL_EYE_CANDY = [
    "lolcatjs",
    "figlet-cli",
    "boxes",
    "cowsay",
    # "obsidian",
    # "istio",
    # "cointop",
]


# System & Network Monitoring - System resource monitors, process viewers, network analysis, and system info tools
PACKAGES_SYSTEM_MONITORS = [
    "btop",
    "btm",
    "ntop",
    "procs",
    "cpufetch",
    "fastfetch",
    "pstop",
]




# Search & Archive Tools - File and content search utilities, archive management
PACKAGES_FILE = [
    "yazi",  # slowest of the group (pulls its previewers), so it leads
    "fd",
    "fzf",
    "tv",
    "rg",
    "rga",
    "ugrep",
    "ouch",
    "pistol",
    "bat",
    "viu",
    # "xplr",
    # "joshuto",
    # "lf",
    # "nnn",
    "superfile",
    "tere",
    # "exa",
    "lsd",
    "zoxide",
    "diskonaut",
    "dua",
    "dust",
    "pdu",
    "cpz",
    "rmz",
]

NETWORK = [
    "bandwhich",
    "psnet",
    "ipinfo",
    "sniffnet",
    "topgrade",
    "speedtest",
    "rclone",
    # "bytehound",
    # "transmission",
    # "xcrawl3r",

]

# Terminal & Shell Enhancements - Terminal multiplexers, shell history, and prompts
PACKAGES_TERMINAL_SHELL = [
    "nerdfont",
    "tuios",
    # "mprocs",
    "mcfly",
    # "atuin",
    "starship",
    # "gotty",
    # "ttyd",
]


PACKAGE_NAME: TypeAlias = Literal[
    "sysabc",
    "shell", "search", "sys-monitor", "code-analysis", "termabc",
    "dev", "dev-utils", "eye", "agents", "terminal", "browsers", "editors",
    "db-all", "db-cli", "db-desktop", "db-web", "db-tui",
    "media", "gui", "nw", "file-sharing", "productivity",
]

# A group is installed in the order it lists its apps: put the slow ones first, the rest of the batch runs alongside them.
PACKAGE_GROUP2NAMES: dict[PACKAGE_NAME, list[str]] = {
    "sysabc": ["sysabc"],

    "shell": PACKAGES_TERMINAL_SHELL,
    "search": PACKAGES_FILE,
    "sys-monitor": PACKAGES_SYSTEM_MONITORS,
    "code-analysis": PACKAGES_CODE_ANALYSIS,
    "termabc": [*PACKAGES_FILE, *PACKAGES_TERMINAL_SHELL, *PACKAGES_CODE_ANALYSIS, *PACKAGES_SYSTEM_MONITORS,],

    "dev": [*PACKAGES_TERMINAL_EMULATORS,
            *PACKAGES_BROWSERS, *PACKAGES_CODE_EDITORS, *PACKAGES_DATABASE,
            *PACKAGES_MEDIA, *PACKAGES_FILE_SHARING, *PACKAGES_DEV_UTILS,
            *PACKAGES_CODE_ANALYSIS, *PACKAGES_PRODUCTIVITY, *TERMINAL_EYE_CANDY,],
    "dev-utils": PACKAGES_DEV_UTILS,
    "eye": TERMINAL_EYE_CANDY,
    "agents": AGENTS,
    "terminal": PACKAGES_TERMINAL_EMULATORS,
    "browsers": PACKAGES_BROWSERS,
    "editors": PACKAGES_CODE_EDITORS,

    "db-all": PACKAGES_DATABASE,
    "db-cli": DB_CLI,
    "db-desktop": DB_DESKTOP,
    "db-web": DB_WEB,
    "db-tui": DB_TUIS,

    "media": PACKAGES_MEDIA,
    "gui": GUI,
    "nw": NETWORK,
    "file-sharing": PACKAGES_FILE_SHARING,
    "productivity": PACKAGES_PRODUCTIVITY,
}
