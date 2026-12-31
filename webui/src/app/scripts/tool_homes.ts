import type { AppContext, ToolOptions } from "./context";
import { lineage, state, type CommandNode } from "../../scripts/state";
import { SPACES } from "./catalog";
import { titleOf } from "./words";

// Where a tool lives once a page shows it. The Toolbox lists only the tools no page shows, so nothing is offered twice, and search sends a
// person to the page. So far this covers the DevOps collection; a tool that is not listed here stays in the Toolbox. What is left of DevOps
// there is what StackOps' own developers use (exploring the CLI and the Python API, docs, builds, releases), which belongs to no page.
// Each entry is one address with the tools shown there, listed by their full paths:
//   `does`  the page does what the command does (the Apps page installs, the Projects page lists), so opening the tool goes to the address;
//   `opens` the page offers the tool itself, as a view built for it (features.js) or as the command's own form behind a card or a button,
//           so opening the tool opens that.
// `groups` are the collections whose own Toolbox address leads here once all their tools are on pages.
// A tool that is added to the CLI later is in no entry, so it shows up in the Toolbox until it is given a place.
const SHOWN: { at: string; groups?: string[]; does?: string[]; opens?: string[] }[] = [
  { at: "#/apps", groups: ["devops software"], does: ["devops software install", "devops software uninstall", "devops software explore", "devops software check", "devops software list"] },
  { at: "#/apps/activity", opens: ["devops software report", "devops software update-attrs"] },
  // The cloud tools are sheets the Data page opens from its cards; mounting has a page of its own under Machine.
  { at: "#/data", opens: ["cloud sync", "cloud copy", "cloud transfer"] },
  { at: "#/machine/cloud-mount", opens: ["cloud mount"] },
  {
    at: "#/data", groups: ["devops data"], does: ["devops data list", "devops data validate"],
    opens: ["devops data sync", "devops data register", "devops data subset", "devops data encrypt", "devops data decrypt"],
  },
  { at: "#/projects", groups: ["devops repos"], does: ["devops repos list"], opens: ["devops repos sync", "devops repos register", "devops repos action"] },
  {
    at: "#/projects/versions", groups: ["devops repos version"],
    opens: ["devops repos version list", "devops repos version declare", "devops repos version status", "devops repos version checkout"],
  },
  { at: "#/projects/guard", opens: ["devops repos guard"] },
  {
    at: "#/dotfiles", groups: ["devops config dotfiles"], does: ["devops config dotfiles status"],
    opens: ["devops config dotfiles sync", "devops config dotfiles collect", "devops config dotfiles register", "devops config dotfiles export", "devops config dotfiles import"],
  },
  // Where a list is kept, creating it, checking it and editing it: Home's Settings files does all four for every list, on one card each.
  { at: "#/home/files/software", does: ["devops software path", "devops software init", "devops software validate", "devops software edit"] },
  { at: "#/home/files/data", does: ["devops data path", "devops data init", "devops data edit"] },
  { at: "#/home/files/repos", does: ["devops repos path", "devops repos init", "devops repos validate", "devops repos edit"] },
  { at: "#/home/files/dotfiles", does: ["devops config dotfiles path", "devops config dotfiles init", "devops config dotfiles validate"] },
  { at: "#/home/files/layouts", does: ["terminal path", "terminal init", "terminal validate", "terminal edit"] },
  { at: "#/home/files", does: ["agents config path"], opens: ["devops config edit", "devops config path", "devops config init", "devops config validate", "devops config export-example"] },
  // The guided setup's steps, and under them the three defaults that are not steps because each has a usual value.
  {
    at: "#/home/setup", groups: ["devops config setup"],
    opens: [
      "devops config setup cloud", "devops config setup agent", "devops config setup data", "devops config setup dotfiles", "devops config setup layouts", "devops config setup secrets",
      "devops config setup editor", "devops config setup browser", "devops config setup local-model",
    ],
  },
  { at: "#/home/scripts", opens: ["devops config init-script"] },
  { at: "#/home/assets", opens: ["devops config copy-assets"] },
  { at: "#/", groups: ["devops config"], opens: ["devops config interactive"] },
  // What runs now and the saved layouts are the Sessions page itself; its buttons start, open, end and save sessions.
  { at: "#/sessions", does: ["terminal summary", "terminal list"], opens: ["terminal run", "terminal attach", "terminal kill", "terminal export"] },
  {
    at: "#/sessions", groups: ["devops config terminal"],
    opens: [
      "devops config setup multiplexer", "devops config terminal config-shell", "devops config terminal starship-theme", "devops config terminal wezterm-theme",
      "devops config terminal ghostty-theme", "devops config terminal pwsh-theme", "devops config terminal windows-terminal-theme",
    ],
  },
  {
    at: "#/sessions/tmux-style", groups: ["devops config terminal tmux-style"],
    opens: [
      "devops config terminal tmux-style status", "devops config terminal tmux-style install-oh-my-tmux", "devops config terminal tmux-style apply-stackops-local",
      "devops config terminal tmux-style preset", "devops config terminal tmux-style set-option", "devops config terminal tmux-style reload",
    ],
  },
  {
    at: "#/vault", groups: ["devops vault"],
    opens: [
      "devops vault search", "devops vault load", "devops vault stats", "devops vault subset", "devops vault add", "devops vault rotate", "devops vault delete",
      "devops vault path", "devops vault init", "devops vault validate",
    ],
  },
  {
    at: "#/vault/bitwarden", groups: ["devops vault bitwarden"],
    opens: [
      "devops vault bitwarden search", "devops vault bitwarden load", "devops vault bitwarden login-and-unlock", "devops vault bitwarden export-session",
      "devops vault bitwarden sync", "devops vault bitwarden clean-cache",
    ],
  },
  { at: "#/scripts", groups: ["devops scripts"], does: ["devops scripts run", "devops scripts list", "devops scripts path", "devops scripts edit"] },
  {
    at: "#/security", groups: ["devops security"], does: ["devops security scan", "devops security status", "devops security list"],
  },
  { at: "#/security/scans", does: ["devops security report", "devops security history"] },
  { at: "#/security/tools", opens: ["devops security upload", "devops security download", "devops security install", "devops security export"] },
  {
    at: "#/network", groups: ["devops network", "devops network device"], does: ["devops network show-address"],
    opens: [
      "devops network share-terminal", "devops network share-server", "devops network send", "devops network receive", "devops network share-temp-file",
      "devops network vscode-share", "devops network device connect-wifi",
    ],
  },
  { at: "#/network/wsl", opens: ["devops network device bind-wsl-port", "devops network device open-wsl-port", "devops network device link-wsl-windows"] },
  {
    at: "#/network/ssh", groups: ["devops network ssh"], does: ["devops network ssh debug"],
    opens: ["devops network ssh install-server", "devops network ssh add-key", "devops network ssh map-port", "devops network ssh change-port"],
  },
  { at: "#/network/warp", opens: ["devops network cloudflare connect-warp", "devops network cloudflare switch-public-ip", "devops network cloudflare add-ip-exclusion-to-warp"] },
  {
    at: "#/network/tunnels", groups: ["devops network cloudflare"],
    opens: ["devops network cloudflare tunnel-status", "devops network cloudflare run-tunnel", "devops network cloudflare reinstall-tunnel-service"],
  },
  { at: "#/network/tunnel-connectors", opens: ["devops network cloudflare update-connectors"] },
  { at: "#/network/tunnel-routes", opens: ["devops network cloudflare sync-routes"] },
  // The Agents page: what runs now, health, and one workbench area for each kind of thing agents work with.
  { at: "#/agents", does: ["agents status"], opens: ["agents run-interactive", "agents ask"] },
  { at: "#/agents/prompts", opens: ["agents run-prompt"] },
  { at: "#/agents/health", groups: ["agents config"], does: ["agents doctor"], opens: ["agents add-mcp", "agents add-skill", "agents config init", "agents config validate"] },
  {
    at: "#/agents/browser", groups: ["agents browser"], does: ["agents browser status", "agents browser profiles"],
    opens: [
      "agents browser install", "agents browser launch", "agents browser close", "agents browser batch-launch", "agents browser batch-close",
      "agents browser declutter", "agents browser replicate",
    ],
  },
  { at: "#/agents/desktop", groups: ["agents computer"], does: ["agents computer status"], opens: ["agents computer control"] },
  {
    at: "#/agents/models", groups: ["agents local"], does: ["agents local doctor"],
    opens: ["agents local discover", "agents local pull", "agents local rm", "agents local connect", "agents local install", "agents local serve"],
  },
  { at: "#/agents/second-brain", does: ["agents second-brain status", "agents second-brain alert list"], opens: ["agents second-brain init", "agents second-brain prune"] },
  { at: "#/agents/loops", groups: ["agents iter"], does: ["agents iter status"], opens: ["agents iter clean", "agents iter close"] },
  { at: "#/agents/setup", opens: ["agents init", "agents reset"] },
  { at: "#/machine", groups: ["utils machine"], does: ["devops self status", "utils machine specs"] },
  { at: "#/machine/processes", opens: ["utils machine kill-process"] },
  { at: "#/machine/autostart", does: ["utils machine autostart-remove", "utils machine autostart-apply"], opens: ["utils machine autostart", "utils machine autostart-add"] },
  { at: "#/machine/devices", opens: ["utils machine list-devices"] },
  { at: "#/machine/mount", opens: ["utils machine mount"] },
  { at: "#/machine/windows", opens: ["utils machine window"] },
  { at: "#/machine/environment", opens: ["utils machine environment"] },
  { at: "#/machine/cleanup", does: ["utils machine clean-drive"] },
  // Routines are Dagu's to run; the page shows how it stands, lists what is registered and writes a new one.
  { at: "#/machine/routines", groups: ["devops routines"], opens: ["devops routines status", "devops routines setup", "devops routines new", "devops routines path"] },
  { at: "#/machine/update", opens: ["devops self update"] },
  // Where this copy of StackOps comes from, and getting its source: parts of the same page.
  { at: "#/machine/update/install", opens: ["devops self install"] },
  { at: "#/machine/update/source", opens: ["devops self clone"] },
];

const HOMES = new Map<string, { hash: string; lands: boolean }>(SHOWN.flatMap(({ at, does = [], opens = [] }) => [...does.map((path) => [path, { hash: at, lands: true }] as const), ...opens.map((path) => [path, { hash: at, lands: false }] as const)]));
const GROUP_HOMES = new Map(SHOWN.flatMap(({ at, groups = [] }) => groups.map((path) => [path, at] as const)));

// Where a tool is shown, or nothing for a tool that is only in the Toolbox. `lands` is true when opening the tool means going to `hash`.
export const homeOf = (path: string) => HOMES.get(path);

// The command that starts this very web UI. Offering it from inside itself would only start a second copy.
const SELF_PATH = "webui";

// Whether the Toolbox still lists it: a tool that no page shows, or a collection that still holds one.
const kept = new Map<string, boolean>();
export function inToolbox(node: CommandNode): boolean {
  if (node.kind === "command") return !HOMES.has(node.path) && node.path !== SELF_PATH;
  if (!kept.has(node.path)) kept.set(node.path, node.children.some(inToolbox));
  return kept.get(node.path)!;
}

// A collection with this few tools lists them all on one page, so none of its own collections is a page with one or two cards on it.
const FEW_TOOLS = 6;
export const listsFlat = (node: CommandNode) => node.kind === "group" && toolsLeft(node) <= FEW_TOOLS;

// The collection the Toolbox shows for an address: the outermost one that lists its tools flat, and below a collection that holds
// nothing but one other collection, that one.
export function landing(node: CommandNode): CommandNode {
  const flat = lineage(node).find(listsFlat);
  if (flat) return flat;
  const inside = node.children.filter(inToolbox);
  return node.kind !== "root" && inside.length === 1 && inside[0].kind !== "command" ? landing(inside[0]) : node;
}

// The collections of the Toolbox a tool or a collection is found under, outermost first: the ones that are pages of the Toolbox.
export const toolboxTrail = (node: CommandNode) => lineage(node).slice(0, -1).filter(item => landing(item) === item);

// How many tools of a collection the Toolbox still lists.
export const toolsLeft = (node: CommandNode): number => (node.kind === "command" ? Number(inToolbox(node)) : node.children.reduce((total, child) => total + toolsLeft(child), 0));

// Where the Toolbox address of a tool or a collection leads once it is shown on a page; nothing while the Toolbox still lists it.
export function movedTo(node: CommandNode) {
  if (inToolbox(node)) return undefined;
  return node.kind === "command" ? HOMES.get(node.path)?.hash : (GROUP_HOMES.get(node.path) ?? firstHome(node));
}

// A collection without an address of its own named above goes where its first tool does.
function firstHome(node: CommandNode): string | undefined {
  for (const child of node.children) {
    const hash = child.kind === "command" ? HOMES.get(child.path)?.hash : firstHome(child);
    if (hash) return hash;
  }
  return undefined;
}

// Home's views have no rail entry of their own, so a tool found on one is said to be there.
const HOME_VIEWS: Record<string, string> = { files: "Settings files", setup: "Guided setup", scripts: "Setup scripts", assets: "Packaged files" };

// Where a person finds a tool or a collection, in words: the page that shows it, or its place in the Toolbox when no page does.
export function placeOf(node: CommandNode) {
  const hash = node.kind === "command" ? HOMES.get(node.path)?.hash : movedTo(node);
  if (!hash) return ["Toolbox", ...toolboxTrail(node).map(titleOf)].join(" › ");
  const view = hash.match(/^#\/home\/([\w-]+)/)?.[1];
  if (hash === "#/" || view) return ["Home", ...(view && HOME_VIEWS[view] ? [HOME_VIEWS[view]] : [])].join(" › ");
  return SPACES.find(space => space.id !== "home" && (hash === space.hash || hash.startsWith(space.hash + "/")))?.title ?? "";
}

// Whether an address is one of the rail's pages itself, and not a view inside one.
export const isPageAddress = (hash: string) => SPACES.some(space => space.hash === hash);

// Goes to an address. When the address is already the one shown it does not change, so the page is told to show itself again.
export function goTo(hash: string) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = hash;
}

// Opens a tool where it lives: on its page when the page does the tool's job, and as the tool itself otherwise.
export function openTool(tools: AppContext["tools"], path: string, options?: ToolOptions) {
  const home = HOMES.get(path);
  if (home?.lands) goTo(home.hash);
  else tools.open(path, options);
}

// A collection's Toolbox address, as the Toolbox and search both write it.
export const toolboxHash = (node: CommandNode) => (node.path === "" ? "#/tools" : `#/tools/${node.path.split(" ").map(encodeURIComponent).join("/")}`);

// Where a collection is found: its Toolbox address while the Toolbox lists it, and the page that shows its tools once it does not.
export const collectionHash = (node: CommandNode) => movedTo(node) ?? toolboxHash(node);

// Every listed path has to name a command, or a renamed command would quietly come back to the Toolbox and leave its entry here dead.
export function strayPaths() {
  return [...HOMES.keys(), ...GROUP_HOMES.keys()].filter((path) => !state.nodes.has(path));
}
