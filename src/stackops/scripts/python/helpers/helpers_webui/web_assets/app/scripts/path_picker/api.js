import { request, state } from "/assets/scripts/state.js";

const API = "/api/path-picker";
const RECENT_KEY = "stackops-webui-recent-paths";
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
    sender.open("PUT", `${API}/drops/${batch}/file?${new URLSearchParams({ path: relative })}`);
    sender.setRequestHeader("Content-Type", "application/octet-stream");
    sender.responseType = "json";
    sender.upload.onprogress = (event) => onSent(event.loaded);
    sender.onload = () => (sender.status === 201 ? resolve(sender.response) : reject(new Error(sender.response?.error ?? `${file.name} could not be saved on this machine.`)));
    sender.onerror = () => reject(new Error("The StackOps server is not answering. Check that it is still running."));
    sender.send(file);
  });
}

// The last few paths picked for one purpose ("share a folder", "send a file"), newest first, kept in this browser.
const readRecent = () => JSON.parse(localStorage.getItem(RECENT_KEY) ?? "{}");
export const recentPaths = (purpose) => readRecent()[purpose] ?? [];
export function noteRecentPath(purpose, path) {
  const kept = readRecent();
  kept[purpose] = [path, ...(kept[purpose] ?? []).filter((item) => item !== path)].slice(0, RECENT_LIMIT);
  localStorage.setItem(RECENT_KEY, JSON.stringify(kept));
}
