import { type CurrentState, dirtyCount, home } from "../update/words";
import type * as Wire from "../../../../../api/contracts";
import { request, state as app } from "../../../../../scripts/state";
import { plural } from "../../../words";

export const INSTALL_TOOL = ["devops", "self", "install"];
export const CLONE_TOOL = ["devops", "self", "clone"];
export const INSTALL_PATH = INSTALL_TOOL.join(" ");
export const CLONE_PATH = CLONE_TOOL.join(" ");
// The two parts of Update StackOps the tools live at: the card that says where StackOps comes from, and the sheet that gets the source.
export const PART_HASHES = { install: "#/machine/update/install", source: "#/machine/update/source" };

// What an install leaves for the person to do, in the words the update uses for the same thing.
export const RESTART_AFTER_INSTALL =
  "This page comes from the program that was running before the install, and it keeps running that copy until the program restarts. One button on this page does that, and this address and your sign-in stay.";

// What the page reads for the two tools (machine_install_routes.py). None of these changes anything.
export type Lane = "package" | "source";
export type Release = Wire.ReleaseView | { trouble: "server"; enough: true };
export type InstallationView = { state: CurrentState; busy: boolean };
export interface SourceChoice {
  typed: string;
  folder: Wire.FolderView | null;
  from: "other" | "ssh" | "https";
  remote: string;
  branch: string;
  shallow: boolean;
  depth: number;
  pull: boolean;
  install: boolean;
}

const API = "/api/machine/install";
export const readPlan = (signal?: AbortSignal) => request<Wire.MachineInstallPlan>("GET", `${API}/plan`, undefined, signal);
export const readFolder = (path: string, signal?: AbortSignal) =>
  request<Wire.FolderView>("GET", `${API}/folder?${new URLSearchParams({ path, base: app.settings.workingDirectory })}`, undefined, signal);
export const readRefs = (signal?: AbortSignal) => request<Wire.RefsView>("GET", `${API}/refs`, undefined, signal);
export const readRelease = (fresh: boolean, signal?: AbortSignal) =>
  request<Wire.ReleaseView>("GET", `${API}/release${fresh ? "?fresh=1" : ""}`, undefined, signal);

// Which of the two ways uv's stackops tool is installed: "package", "source", or "" for a copy that is neither (a copied folder, a git
// address, a downloaded file) and for a machine with no such tool.
export function laneOf(state: CurrentState) {
  const install = state.installed;
  if (!install?.uv_tool) return "";
  return install.source === "index" ? "package" : install.source === "checkout" ? "source" : "";
}

// The command for a switch. The released package is the command as it is; the source folder is its one switch.
export const switchArguments = (target: Lane) => [...INSTALL_TOOL, ...(target === "source" ? ["--dev"] : [])];

// The command for getting the source, from the sheet's choices. A folder that already holds a checkout is not downloaded again, so where
// from and how deep do not apply to it, and bringing it up to date does not apply to a new one. The command reads them the same way.
export function cloneArguments(choice: SourceChoice, dryRun: boolean) {
  if (!choice.folder) throw new Error("Choose a source folder first.");
  const reuses = choice.folder.kind === "checkout";
  return [
    ...CLONE_TOOL,
    choice.folder.path,
    ...(!reuses && choice.from === "ssh" ? ["--ssh"] : []),
    ...(!reuses && choice.from === "other" ? ["--remote", choice.remote.trim()] : []),
    ...(choice.branch ? ["--branch", choice.branch] : []),
    ...(!reuses && choice.shallow ? ["--depth", String(choice.depth)] : []),
    ...(reuses && choice.pull ? ["--pull"] : []),
    ...(choice.install ? ["--install"] : []),
    ...(dryRun ? ["--dry-run"] : []),
  ];
}

// A checkout in a line: its branch, what is not committed, and where it stands against the branch it follows.
export function checkoutLine(checkout: Wire.CheckoutView) {
  const dirty = dirtyCount(checkout);
  return [
    checkout.branch ? `Branch ${checkout.branch}` : "No branch checked out",
    dirty > 0 ? `${plural(dirty, "file")} not committed` : "nothing waiting to be committed",
    checkout.behind > 0 && `${plural(checkout.behind, "commit")} behind`,
    checkout.ahead > 0 && `${plural(checkout.ahead, "commit")} not pushed`,
  ]
    .filter(Boolean)
    .join(" · ");
}

// Why an install cannot be started from this page as things stand, with the way forward, or null. `command` is what to run or copy.
export function installBlocker(state: CurrentState, plan: Wire.MachineInstallPlan, command: string) {
  if (app.boot.platform === "Windows" && state.installed?.uv_tool) {
    return {
      title: "Windows cannot replace StackOps while it is running",
      body: "This web UI is StackOps running, so an install cannot finish from here. Stop the web UI, then run this in a terminal.",
      command,
    };
  }
  if (!plan.uv_ready) {
    return {
      title: "uv is not where the install looks for it",
      body: `The install calls uv at ${home(plan.uv_path)}, and nothing is there. uv's own installer puts it in that place. Run this in a terminal, then check again.`,
      command: plan.uv_installer,
    };
  }
  return null;
}

// Why the usual folder cannot be switched to, or "" when it can. The switch downloads the source only when that folder is not there at all,
// and otherwise installs from whatever is in it.
export function usualTrouble(usual: Wire.FolderView) {
  const folder = home(usual.path);
  if (usual.kind === "missing" || usual.project) return "";
  if (usual.kind === "file") return `${folder} is a file, and the switch needs a folder there. Move it away, or get the source into another folder.`;
  if (usual.kind === "empty")
    return `${folder} is an empty folder, and the switch only downloads the source when that folder is not there at all. Use Get the source, which fills it.`;
  return `${folder} holds something that is not the StackOps source. Move it away, or get the source into another folder.`;
}
