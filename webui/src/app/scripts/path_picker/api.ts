import type * as Wire from "../../../api/contracts";
import { machineBase, machinePath, request, state } from "../../../scripts/state";

const API = "/api/path-picker";
const RECENT_KEY = "stackops-webui-recent-paths";
const recentKey = () => `${RECENT_KEY}${machineBase()}`;
const RECENT_LIMIT = 6;
const base = () => state.settings.workingDirectory;
const params = (values: Record<string, string>) => new URLSearchParams({ base: base(), ...values });
type Suggestion = Wire.Suggestion | Wire.FrequentSuggestion;
type Places = { places: Wire.PathPickerBrowsePlace[]; frequent: Wire.Frequent[] };

export const suggestPaths = (text: string, kind: "any" | "file" | "folder", from?: string) =>
  request<{ entries: Suggestion[] }>("GET", `${API}/suggest?${params(from ? { text, kind, base: from } : { text, kind })}`);
export const listFolder = (path: string, signal?: AbortSignal) => request<Wire.FolderListing>("GET", `${API}/list?${params({path})}`, undefined, signal);
export const readPlaces = () => request<Places>("GET", `${API}/places?${params({})}`);
export const lookAt = (path: string) => request<Wire.PathMeasure>("GET", `${API}/look?${params({path})}`);
export const locateDropped = (items: Wire.DroppedItem[], hints: string[]) => request<{found: (string | null)[]}>("POST", `${API}/locate`, { items, base: base(), hints } satisfies Wire.LocateRequest);
export const startDrop = (bytes: number) => request<Wire.DropBatch>("POST", `${API}/drops`, { bytes });
export const removeDrop = (batch: string) => request<void>("DELETE", `${API}/drops/${batch}`);

// One file of a drop, sent as it is. `onSent(bytes)` hears how much of it has gone so far, which a plain fetch cannot tell.
export function sendDroppedFile(batch: string, relative: string, file: File, onSent: (bytes: number) => void) {
  return new Promise<{path: string; size: number}>((resolve, reject) => {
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
const readRecent = (): Record<string, string[]> => JSON.parse(localStorage.getItem(recentKey()) ?? "{}");
export const recentPaths = (purpose: string) => readRecent()[purpose] ?? [];
export function noteRecentPath(purpose: string, path: string) {
  const kept = readRecent();
  kept[purpose] = [path, ...(kept[purpose] ?? []).filter((item) => item !== path)].slice(0, RECENT_LIMIT);
  localStorage.setItem(recentKey(), JSON.stringify(kept));
}

// A name inside a folder, as a path, with the separator the folder's own path is written with.
export const joinPath = (folder: string, name: string) => `${folder}${/[\\/]$/.test(folder) ? "" : folder.includes("\\") ? "\\" : "/"}${name}`;

// What a file holds, for the preview beside the explorer's list (`path_picker_preview.py`). `signal` drops a reading the explorer has moved on
// from. `fileAddress` is where a picture, a PDF, a sound or a video is fetched from as it is.
export const previewFile = (path: string, signal: AbortSignal) => request<Wire.FilePreview>("GET", `${API}/preview?${new URLSearchParams({ base: base(), path })}`, undefined, signal);
export const fileAddress = (path: string) => machinePath(`${API}/file?${new URLSearchParams({ base: base(), path })}`);

// Whether the explorer shows its preview, kept in this browser.
const PREVIEW_KEY = "stackops-webui-explorer-preview";
export const previewWanted = () => localStorage.getItem(PREVIEW_KEY) !== "off";
export const keepPreviewWanted = (wanted: boolean) => localStorage.setItem(PREVIEW_KEY, wanted ? "on" : "off");
