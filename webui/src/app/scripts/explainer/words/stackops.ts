
import type { Architecture } from "../catalog";

export const WORDS: Architecture = {
  title: "Manage your digital footprint",
  components: {
    core: {
      commands: ["devops config", "devops self status"], detail: "Each action runs on a machine and starts in a folder. The command determines which bundled, personal and workspace settings it can use. Each branch groups related tasks. Select a component to see what it does, which commands it uses and how it connects to other tasks.",
    },
    cli: {
      commands: ["stackops --skill", "stackops --help"], detail: "Call a tool directly or put stackops before its name. The eight tools are devops, cloud, terminal, agents, utils, seek, preview and fire. In a terminal you can use pickers. For automation, pass explicit choices and request JSON where the command supports it.",
    },
    web: {
      commands: ["stackops webui"], detail: "The browser talks to the StackOps server on the selected machine. Views read results and files there. Interactive commands open in Activity, where you can answer prompts and see their output. Ask an agent adds the page context to your request and opens a chat there.",
    },
    remote: {
      commands: ["stackops webui"], detail: "Choose a host in Machines. SSH forwards a local port to a StackOps web server on that host. The tab now shows its files, and commands run there. Disconnecting leaves that server and its jobs running. Stop ends them. An unused remote server shuts down after 72 hours without a page or task.",
    },
    git: {
      commands: ["devops repos register", "devops repos sync", "devops repos action"], detail: "The project registry records local folders and how to sync them. Sync can clone missing Git repositories or use Guard for an encrypted copy. A repository action can run the same command across your selection. Registration is optional for workspace discovery.",
    },
    work: {
      commands: ["terminal list", "agents config"], detail: "StackOps can find the enclosing Git repository or use a folder with at least two immediate Git repositories. Workspace layouts, prompts and MCP catalogs can come from this root and its children. A personal layout or prompt can also run outside a project.",
    },
    versions: {
      commands: ["devops repos version"], detail: "A named version records branches and commits across repositories. Compare it with the workspace or restore it into clean, existing repositories. Checkout can fetch missing commits from Git or Guard. It does not clone missing repositories.",
    },
    checks: {
      commands: ["utils pyproject init", "utils pyproject type-check", "utils pyproject type-fix"], detail: "Set up a uv project or prepare dependency upgrades. Type checks write issue lists. Type-fix can turn a list into an agent layout. You choose whether to launch it. Test generation can also prepare agent work for a project.",
    },
    read: {
      commands: ["seek", "preview", "utils file"], detail: "Seek searches file names, text, symbols or meaning. It can open a match in an editor or return JSON. Preview chooses a reader for a path, such as a notebook, table viewer or SQL client. In the web app, Find uses seek and Explorer has its own file previews.",
    },
    code: {
      commands: ["fire run", "fire jupyter", "fire marimo", "fire streamlit"], detail: "Choose a path or Python function to run, launch a Streamlit app or open a notebook. A terminal pane can run the same commands. For a named script from a project, personal collection or the library, use the script runner.",
    },
    setup: {
      commands: ["agents init", "agents doctor", "agents reset"], detail: "Set up agent instructions and configuration in the repository. Install skills and MCP entries for the intended scope. Doctor shows the source of each resource. Reset previews what it would remove.",
    },
    tools: {
      commands: ["agents add-skill", "agents add-mcp"], detail: "A skill provides instructions. An MCP entry tells the selected agent how to reach a tool, such as desktop control. Installing a connection and starting the service are separate actions.",
    },
    bench: {
      commands: ["agents local", "agents browser", "agents computer"], detail: "Inspect Ollama or vLLM servers, discover, pull or remove Ollama models, connect coding agents to Ollama, or start a vLLM server. Browser tooling manages automation profiles. Desktop control can expose a local MCP endpoint to a configured agent. These are separate choices.",
    },
    prompt: {
      commands: ["agents run-prompt"], detail: "Select a prompt from the library, your own list, the workspace or a specific file. Add text, context files or a skill reference. Dagu can run the same prompt without a picker.",
    },
    run: {
      commands: ["agents ask", "agents run-prompt", "agents run-interactive"], detail: "Ask a question, launch an interactive chat or run a prepared prompt. A prompt can run here, in a selected sandbox or as a T3 Code thread. A pane can start an agent, but a terminal layout is optional.",
    },
    live: {
      commands: ["agents status", "agents iter"], detail: "Inspect live TUIOS, Herdr or Agent of Empires agents, or unsettled T3 Code threads. The web app can request snapshots from other hosts over SSH. Supported agents can answer a check-in in a fork. Iteration maintenance is specific to Herdr.",
    },
    brain: {
      commands: ["agents second-brain init", "agents run-interactive --followup"], detail: "An agent can work in the Second Brain repository and consult previous work. Recording updates and alerts takes explicit actions. Follow-up can resume or fork a recorded conversation. Init updates managed guidance and preserves personal instructions.",
    },
    log: {
      commands: ["agents second-brain append", "agents second-brain alert", "agents second-brain status"], detail: "Append links a work item to the agent and session that handled it. An alert has its own file and stays open until someone closes it. Status reports recent activity, instructions and open alerts.",
    },
    layout: {
      commands: ["terminal run", "terminal run-all", "terminal export"], detail: "Choose a personal or workspace layout, or select individual tabs. Each pane can specify its own folder and command. Run-all can limit how many tabs run at once. Export can turn supported live sessions back into runnable layouts.",
    },
    sessions: {
      commands: ["terminal attach", "terminal summary", "terminal trace"], detail: "Layouts start sessions in tmux by default. Other choices include Zellij, TUIOS, Herdr and Agent of Empires. A pane can start a shell, script or coding agent. Session tracing follows the panes. Agent status has a separate set of supported backends.",
    },
    scripts: {
      commands: ["devops scripts run", "terminal run"], detail: "Look up a script by name in the workspace, personal collection or library, or use its path. A routine can run a script with uv, Bash or PowerShell, or ask StackOps to start a personal layout. The OS can start these targets too.",
    },
    startup: {
      commands: ["utils machine autostart-add", "utils machine autostart-apply"], detail: "Register a script or personal layout to run at sign-in. Linux also supports starting at boot. The OS owns this trigger independently of Dagu. Apply can install matching saved startup entries on another machine.",
    },
    routines: {
      commands: ["devops routines setup", "devops routines new"], detail: "Choose a script, a personal layout or a saved prompt. StackOps writes a starter workflow for Dagu with an optional schedule. It limits the run to this machine unless you choose otherwise.",
    },
    dagu: {
      commands: ["devops routines status", "dagu start-all"], detail: "You start Dagu separately. While running, Dagu reads the workflows, launches each target and owns timeouts, retries, logs and history. A layout launch can finish while its sessions keep running.",
    },
    source: {
      commands: ["devops vault", "devops vault bitwarden"], detail: "User and workspace vaults are local JSON files. StackOps does not encrypt those files. Bitwarden has its own sign-in, unlock, search, sync and load commands. The source you choose determines which entries are available.",
    },
    vault: {
      commands: ["devops vault load", "devops vault rotate"], detail: "A load gives the chosen environment variables to one command, a new terminal or the current wrapped shell. Child processes can inherit them. Rotate replaces existing keys in one selected file entry.",
    },
    crypt: {
      commands: ["devops data encrypt", "devops data decrypt"], detail: "Encrypt or decrypt a file or directory locally. A password or the recipient's key protects the contents. Neither action needs a cloud destination.",
    },
    scan: {
      commands: ["devops security"], detail: "Choose installed apps or files. The scan sends the hash to VirusTotal. If VirusTotal has no report, the scan uploads the whole file for analysis. StackOps keeps local run history and reports. Uploading checked files to cloud storage is a separate option.",
    },
    network: {
      commands: ["devops network", "cloud transfer"], detail: "Inspect addresses, manage SSH access or set up a forward or Cloudflare tunnel. Cloud transfer can move files over SSH. The web app's machine switcher uses SSH for a different purpose, forwarding the other host's web app.",
    },
    paths: {
      commands: ["cloud transfer"], detail: "Transfer a file or directory over SSH using a machine and path at each end. This moves a copy between hosts without a cloud storage provider. A sender on another machine can also use the separate send and receive commands.",
    },
    share: {
      commands: ["devops network share-server", "devops network share-terminal", "devops network vscode-share"], detail: "Start a folder server, a shared terminal or an editor workspace. You can also issue a temporary file link. These give someone access to a running service. Sending a copy uses a different path.",
    },
    send: {
      commands: ["devops network send"], detail: "For a receiver-proposed transfer, the sender needs the proposal and the requested file. A person or agent supplies them. StackOps encrypts the payload, then croc carries it to the receiver. With --propose the sender makes the QR code instead, and it holds the matching receive command. Fetching a file from cloud storage is a separate step.",
    },
    recv: {
      commands: ["devops network receive --propose"], detail: "The receiver can make a QR code containing the matching send command and wait. A person passes it to the sender. In password mode the QR contains the password. Key mode uses a fingerprint and keeps the private key here. The receiver decrypts the arriving file.",
    },
    data: {
      commands: ["utils file", "devops data"], detail: "Choose the files to back up, transfer or encrypt. Local archives, registered backups and direct cloud transfers are separate operations. File utilities also cover editing, downloads, PDFs and databases.",
    },
    backup: {
      commands: ["devops data register", "devops data sync"], detail: "Register local and remote paths with the relevant systems and optional compression or encryption. Up copies selected items to storage. Down retrieves them and reverses the chosen packaging. A cloud copy upload can also register an item.",
    },
    guard: {
      commands: ["devops repos guard"], detail: "With both copies present, Guard downloads and unlocks the cloud archive, commits local work and merges the histories in a separate worktree. After a successful fast-forward it packs and encrypts the repo with GPG, then uploads the new archive. Restoration and replacement have separate modes.",
    },
    cloud: {
      commands: ["cloud copy", "cloud sync", "cloud mount"], detail: "Guard, registered backups and direct transfers can use the same remote. Guard always encrypts its archive. Each backup has its own policy. Direct directory sync transfers the contents without a ZIP or GPG step.",
    },
    copy: {
      commands: ["cloud copy", "cloud sync", "cloud mount", "cloud onedrive", "cloud transfer"], detail: "Copy moves a file or folder in either direction and can use ZIP and GPG. Sync works on directory contents, including an optional two-way mode. Mount exposes a remote folder locally. OneDrive uses Microsoft Graph, and transfer uses SSH.",
    },
    drive: {
      commands: ["cloud onedrive"], detail: "Use the OneDrive commands to select an account and work with its files over Microsoft Graph. This is a separate route from an rclone remote, which can also point to OneDrive.",
    },
    catalog: {
      commands: ["devops config", "devops self update"], detail: "StackOps ships installer definitions, settings and scripts. You can supply your own catalogs and mappings. Guided setup helps choose defaults such as editor, shell, agent and cloud. Updating StackOps refreshes packaged assets by default. Applying settings is a separate choice.",
    },
    apps: {
      commands: ["devops software"], detail: "Pick an app or a package group from the installer catalogs. StackOps selects an installer for the operating system. Check looks for the program on this machine. Install, update and uninstall change what is available.",
    },
    machine: {
      commands: ["utils machine", "devops self status"], detail: "Inspect hardware, disks, the environment and the program search path. Manage processes, startup entries, windows and storage. StackOps status also checks the shell profile, projects, SSH, managed settings, applications and backups.",
    },
    dots: {
      commands: ["devops config dotfiles"], detail: "Collect picks up personal settings and links them back to their usual locations. Your mapping takes precedence over a matching library entry. Sync can link or copy settings to app paths. Export and import move an encrypted archive. Apply the mappings on the receiving machine.",
    },
    shell: {
      commands: ["devops config terminal", "devops scripts run"], detail: "Shell setup loads the profile and wrappers. For commands that need to affect the current shell, the wrapper takes over a prepared script. This is how a vault load can set variables in the terminal you already have open.",
    },
  },
  links: [
    ["cli", "core", "invoke"],
    ["web", "core", "actions"],
    ["web", "remote", "SSH", "both"],
    ["catalog", "apps", "installers"],
    ["apps", "machine", "install"],
    ["machine", "scan", "check files", "opt"],
    ["dots", "shell", "apply"],
    ["vault", "shell", "variables"],
    ["source", "vault", "select"],
    ["git", "work", "checkouts", "both"],
    ["work", "checks", "code", "opt"],
    ["checks", "layout", "type-fix", "opt"],
    ["sessions", "code", "command", "opt"],
    ["routines", "dagu", "workflow"],
    ["dagu", "prompt", "schedule", "opt"],
    ["prompt", "run", "context"],
    ["startup", "scripts", "launch"],
    ["bench", "tools", "endpoints", "opt"],
    ["brain", "log", "read / log", "both"],
    ["guard", "cloud", "ZIP + GPG", "both"],
    ["cloud", "backup", "up / down", "both"],
    ["backup", "data", "paths", "both"],
    ["drive", "copy", "Graph", "both"],
    ["copy", "paths", "SSH", "both"],
    ["network", "share", "publish", "opt"],
    ["send", "recv", "croc"],
    ["catalog", "dots", "mappings"],
    ["apps", "shell", "tools"],
    ["git", "versions", "commits", "both"],
    ["work", "read", "files"],
    ["layout", "sessions", "run / export", "both"],
    ["sessions", "run", "launch", "opt"],
    ["dagu", "scripts", "schedule", "opt"],
    ["run", "live", "observe", "opt"],
    ["cloud", "copy", "rclone", "both"],
    ["data", "crypt", "GPG", "both"],
    ["work", "code", "run a file", "opt"],
    ["tools", "setup", "agent resources", "opt"],
    ["setup", "run", "instructions", "opt"],
    ["run", "brain", "context and follow-up", "extra"],
    ["recv", "data", "save files"],
    ["recv", "send", "proposal", "opt"],
    ["web", "run", "ask an agent", "opt"],
    ["work", "layout", "saved layouts", "opt"],
    ["work", "prompt", "saved prompts", "opt"],
    ["git", "guard", "encrypted sync", "extra"],
    ["guard", "versions", "recover commits", "opt"],
    ["copy", "backup", "register upload", "opt"],
  ],
};
