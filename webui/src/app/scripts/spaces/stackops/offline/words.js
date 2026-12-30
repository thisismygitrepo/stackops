import { request, state } from "../../../../../scripts/state";
import { addressOf, go } from "../words";

export const BUILD_PATH = "devops self build-installer";
export const DOWNLOAD_PATH = "devops self download-installer";
export const CLOUD_SETUP_PATH = "devops config setup cloud";
export const SOURCE_PATH = "devops self clone";
export const JOBS = [["download", "Download one"], ["build", "Build one here"]];
const API = "/api/stackops/guide/offline";
// A folder typed without its root is read from the working folder, as everywhere in the app.
const named = (folder) => new URLSearchParams({ folder, base: state.settings.workingDirectory });

export const readState = () => request("GET", `${API}/state`);
export const readTargets = () => request("GET", `${API}/targets`);
export const readSizes = () => request("GET", `${API}/sizes`);
export const readInstallers = (folder) => request("GET", `${API}/installers?${named(folder)}`);
export const readUploadPlace = (folder) => request("GET", `${API}/upload-place?${named(folder)}`);

const SYSTEMS = { linux: ["Linux", "🐧"], macos: ["macOS", "🍎"], darwin: ["macOS", "🍎"], windows: ["Windows", "⊞"] };

// A system and processor in plain words, from the names the two commands give them: `linux-x64` in the list of published installers,
// `darwin-arm64` in the name of an archive built here. A name that is neither is shown as it is.
export function describeTarget(name) {
  const [first, ...rest] = name.toLowerCase().split("-");
  const chip = /^(arm|aarch)/.test(rest.join("-")) ? "arm" : /^(x64|x86_64|amd64)$/.test(rest.join("-")) ? "x64" : "";
  if (!Object.hasOwn(SYSTEMS, first) || !chip) return { system: name, processor: "", emoji: "📦", label: name, windows: false };
  const [system, emoji] = SYSTEMS[first];
  const processor = system === "macOS" ? (chip === "arm" ? "Apple silicon" : "Intel") : chip === "arm" ? "ARM, 64-bit" : "Intel or AMD, 64-bit";
  return { system, processor, emoji, label: `${system}, ${processor}`, windows: system === "Windows" };
}

export const joinPath = (folder, name) => `${folder.replace(/[\\/]+$/, "")}${folder.includes("\\") && !folder.includes("/") ? "\\" : "/"}${name}`;

// What whoever opened one of the two tools asked for, kept until the view takes it: the job to show and the values to start from.
let arrival = null;
export const takeArrival = () => {
  const taken = arrival;
  arrival = null;
  return taken;
};

export function openJob(job, preset) {
  arrival = { job, preset: preset ?? {} };
  go(addressOf("offline", job));
}
