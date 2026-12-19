import { machineBase, machinePath, request, state } from "/assets/scripts/state.js";

const API = "/api/path-picker";
const RECENT_KEY = "stackops-webui-recent-paths";
const recentKey = () => `${RECENT_KEY}${machineBase()}`;
const RECENT_LIMIT = 6;
const base = () => state.settings.workingDirectory;
const ask = (route, values) => request("GET", `${API}/${route}?${new URLSearchParams({ base: base(), ...values })}`);

// What the picker asks the server (`path_picker_routes.py`). Relative paths are read from the working folder, as everywhere in the app.
// `from` is the folder relative text is read from, for a box that does not read it from the working folder.
export const suggestPaths = (text, kind, from) => ask("suggest", from ? { text, kind, base: from } : { text, kind });
export const listFolder = (path) => ask("list", { path });
export const readPlaces = () => ask("places", {});
export const lookAt = (path) => ask("look", { path });
export const locateDropped = (items, hints) => request("POST", `${API}/locate`, { items, base: base(), hints });
export const startDrop = (bytes) => request("POST", `${API}/drops`, { bytes });
export const removeDrop = (batch) => request("DELETE", `${API}/drops/${batch}`);

// One file of a drop, sent as it is. `onSent(bytes)` hears how much of it has gone so far, which a plain fetch cannot tell.
export function sendDroppedFile(batch, relative, file, onSent) {
  return new Promise((resolve, reject) => {
    const sender = new XMLHttpRequest();
    sender.open("PUT", machinePath(`${API}/drops/${batch}/file?${new URLSearchParams({ path: relative })}`));
    sender.setRequestHeader("Content-Type", "application/octet-stream");
    sender.responseType = "json";
    sender.upload.onprogress = (event) => onSent(event.loaded);
    sender.onload = () => (sender.status === 201 ? resolve(sender.response) : reject(new Error(sender.response?.error ?? `${file.name} could not be saved on this machine.`)));
    sender.onerror = () => reject(new Error("The StackOps server is not answering. Check that it is still running."));
    sender.send(file);
  });
}

// The last few paths picked for one purpose ("share a folder", "send a file"), newest first, kept in this browser per machine.
const readRecent = () => JSON.parse(localStorage.getItem(recentKey()) ?? "{}");
export const recentPaths = (purpose) => readRecent()[purpose] ?? [];
export function noteRecentPath(purpose, path) {
  const kept = readRecent();
  kept[purpose] = [path, ...(kept[purpose] ?? []).filter((item) => item !== path)].slice(0, RECENT_LIMIT);
  localStorage.setItem(recentKey(), JSON.stringify(kept));
}

// A name inside a folder, as a path, with the separator the folder's own path is written with.
export const joinPath = (folder, name) => `${folder}${/[\\/]$/.test(folder) ? "" : folder.includes("\\") ? "\\" : "/"}${name}`;

// What a file holds, for the preview beside the explorer's list (`path_picker_preview.py`). `signal` drops a reading the explorer has moved on
// from. `fileAddress` is where a picture, a PDF, a sound or a video is fetched from as it is.
export const previewFile = (path, signal) => request("GET", `${API}/preview?${new URLSearchParams({ base: base(), path })}`, undefined, signal);
export const fileAddress = (path) => machinePath(`${API}/file?${new URLSearchParams({ base: base(), path })}`);

// Whether the explorer shows its preview, kept in this browser.
const PREVIEW_KEY = "stackops-webui-explorer-preview";
export const previewWanted = () => localStorage.getItem(PREVIEW_KEY) !== "off";
export const keepPreviewWanted = (wanted) => localStorage.setItem(PREVIEW_KEY, wanted ? "on" : "off");
