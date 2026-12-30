import type * as Wire from "../../../../../api/contracts";
import type { AppContext, Preset } from "../../../context";
import { request, state } from "../../../../../scripts/state";
import { addressOf, go } from "../words";

export type OfflineJob = typeof JOBS[number][0];
export type JobSetup = Pick<AppContext, "activity" | "tools"> & {
  state: Wire.OfflineState;
  onPlace(place: Wire.InstallersView | null): void;
};

export const BUILD_PATH = "devops self build-installer";
export const DOWNLOAD_PATH = "devops self download-installer";
export const CLOUD_SETUP_PATH = "devops config setup cloud";
export const SOURCE_PATH = "devops self clone";
export const JOBS = [["download", "Download one"], ["build", "Build one here"]] as const;
const API = "/api/stackops/guide/offline";
// A folder typed without its root is read from the working folder, as everywhere in the app.
const named = (folder: string) => new URLSearchParams({ folder, base: state.settings.workingDirectory });

export const readState = () => request<Wire.OfflineState>("GET", `${API}/state`);
export const readTargets = () => request<Wire.TargetsView>("GET", `${API}/targets`);
export const readSizes = () => request<Wire.OfflineSizes>("GET", `${API}/sizes`);
export const readInstallers = (folder: string) => request<Wire.InstallersView>("GET", `${API}/installers?${named(folder)}`);
export const readUploadPlace = (folder: string) => request<Wire.UploadPlace>("GET", `${API}/upload-place?${named(folder)}`);

const SYSTEMS: Record<string, [string, string]> = { linux: ["Linux", "🐧"], macos: ["macOS", "🍎"], darwin: ["macOS", "🍎"], windows: ["Windows", "⊞"] };

// A system and processor in plain words, from the names the two commands give them: `linux-x64` in the list of published installers,
// `darwin-arm64` in the name of an archive built here. A name that is neither is shown as it is.
export function describeTarget(name: string) {
  const [first, ...rest] = name.toLowerCase().split("-");
  const chip = /^(arm|aarch)/.test(rest.join("-")) ? "arm" : /^(x64|x86_64|amd64)$/.test(rest.join("-")) ? "x64" : "";
  if (!Object.hasOwn(SYSTEMS, first) || !chip) return { system: name, processor: "", emoji: "📦", label: name, windows: false };
  const [system, emoji] = SYSTEMS[first];
  const processor = system === "macOS" ? (chip === "arm" ? "Apple silicon" : "Intel") : chip === "arm" ? "ARM, 64-bit" : "Intel or AMD, 64-bit";
  return { system, processor, emoji, label: `${system}, ${processor}`, windows: system === "Windows" };
}

export const joinPath = (folder: string, name: string) => `${folder.replace(/[\\/]+$/, "")}${folder.includes("\\") && !folder.includes("/") ? "\\" : "/"}${name}`;

// What whoever opened one of the two tools asked for, kept until the view takes it: the job to show and the values to start from.
let arrival: { job: OfflineJob; preset: Preset } | null = null;
export const takeArrival = () => {
  const taken = arrival;
  arrival = null;
  return taken;
};

export function openJob(job: OfflineJob, preset: Preset) {
  arrival = { job, preset };
  go(addressOf("offline", job));
}
