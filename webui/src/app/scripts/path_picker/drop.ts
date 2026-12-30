import type { DroppedChild, DroppedItem } from "../../../api/contracts";
import { state } from "../../../scripts/state";
import { formatBytes, plural } from "../words";
import { locateDropped, lookAt, sendDroppedFile, startDrop } from "./api";

const CHILD_LIMIT = 400;
const FILE_LIMIT = 5000;
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

// A browser hands over what was dropped but never says where it lives. On the machine the page itself runs on, the original is looked for
// by what the browser does tell (name, size, time of change, a folder's content list) and used in place. Anything else is copied over: a
// file from another device, or one the search did not find.
const pageIsLocal = () => LOCAL_HOSTS.includes(location.hostname) && !state.boot.opened_from;
const fileOf = (entry: FileSystemEntry) => new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));

async function* childrenOf(entry: FileSystemEntry) {
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  for (;;) {
    const more = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (more.length === 0) return;
    yield* more;
  }
}

// What has to be read while the drop event is still being handled: afterwards the browser empties it.
export function grabDropped(dataTransfer: DataTransfer) {
  const entries = [...dataTransfer.items].filter((item) => item.kind === "file").map((item) => item.webkitGetAsEntry?.() ?? null);
  const files = [...dataTransfer.files];
  const text = (dataTransfer.getData("text/uri-list") || dataTransfer.getData("text/plain")).split(/\r?\n/).find((line) => line.trim() !== "" && !line.startsWith("#")) ?? "";
  return { text: text.trim(), items: files.map((file, index) => ({ name: file.name, file, entry: entries[index] ?? null })) };
}

type Drop = ReturnType<typeof grabDropped>;
type DropOptions = { kind: "file" | "folder" | "any"; hints: string[]; say: (text: string) => void };
export type DropCopy = { copied: false; batch: null } | { copied: true; batch: string };

async function sketchOf(item: Drop["items"][number]): Promise<DroppedItem> {
  if (!item.entry?.isDirectory) return { name: item.name, kind: "file", size: item.file.size, modified_ms: item.file.lastModified, children: [], complete: true };
  const children: FileSystemEntry[] = [];
  for await (const child of childrenOf(item.entry)) {
    children.push(child);
    if (children.length > CHILD_LIMIT) break;
  }
  const sketched = await Promise.all(children.slice(0, CHILD_LIMIT).map(async (child): Promise<DroppedChild> => ({ name: child.name, kind: child.isDirectory ? "folder" : "file", size: child.isDirectory ? null : (await fileOf(child)).size })));
  return { name: item.name, kind: "folder", size: null, modified_ms: null, children: sketched, complete: children.length <= CHILD_LIMIT };
}

// Every file under what was dropped, each with its path inside the drop.
async function filesOf(items: Drop["items"]) {
  const found: { relative: string; file: File }[] = [];
  async function walk(entry: FileSystemEntry, prefix: string): Promise<void> {
    if (found.length > FILE_LIMIT) return;
    if (!entry.isDirectory) return void found.push({ relative: `${prefix}${entry.name}`, file: await fileOf(entry) });
    for await (const child of childrenOf(entry)) {
      await walk(child, `${prefix}${entry.name}/`);
      if (found.length > FILE_LIMIT) break;
    }
  }
  for (const item of items) {
    if (item.entry) await walk(item.entry, "");
    else found.push({ relative: item.name, file: item.file });
    if (found.length > FILE_LIMIT) break;
  }
  return found;
}

// Turns a drop into a path on the machine the page shows. `kind` is what the box takes ("any", "file" or "folder") and `hints` are folders
// worth looking in first. `say(text)` hears what is going on. Resolves to `{ path, copied, batch }`; `batch` names the copy, for removing it.
export async function settleDrop(dropped: Drop, { kind, hints, say }: DropOptions): Promise<{path: string} & DropCopy> {
  if (dropped.items.length === 0) {
    if (!/^(file:\/\/|\/|~|[A-Za-z]:[\\/])/.test(dropped.text)) throw new Error("Nothing was dropped that this can read. Drop a file or a folder.");
    const found = await lookAt(dropped.text);
    if (found.kind === "missing") throw new Error(`Nothing is at ${found.path} on ${state.boot.host}.`);
    return { path: found.path, copied: false, batch: null };
  }
  const single = dropped.items.length === 1;
  const first = dropped.items[0];
  if (kind === "file" && (!single || first.entry?.isDirectory)) throw new Error(!single ? "This takes one file. Drop them one at a time." : "This takes a file, and that is a folder.");
  if (kind === "folder" && single && !first.entry?.isDirectory) throw new Error("This takes a folder, and that is a file.");
  if (single && pageIsLocal()) {
    say("Looking for it on this machine");
    const [original] = (await locateDropped([await sketchOf(first)], hints).catch(() => ({ found: [null] }))).found;
    if (original) return { path: original, copied: false, batch: null };
  }
  say("Reading what was dropped");
  const files = await filesOf(dropped.items);
  if (files.length > FILE_LIMIT) throw new Error(`That is more than ${FILE_LIMIT.toLocaleString()} files. Choose the folder with Browse instead.`);
  if (files.length === 0) throw new Error("That folder is empty.");
  const total = files.reduce((sum, { file }) => sum + file.size, 0);
  const { batch, folder } = await startDrop(total);
  let done = 0;
  for (const [index, { relative, file }] of files.entries()) {
    const note = files.length === 1 ? file.name : `${index + 1} of ${plural(files.length, "file")}`;
    await sendDroppedFile(batch, relative, file, (sent) => say(`Copying ${note} to ${state.boot.host} · ${formatBytes(done + sent)} of ${formatBytes(total)}`));
    done += file.size;
  }
  const separator = folder.includes("\\") ? "\\" : "/";
  return { path: single ? `${folder}${separator}${first.name}` : folder, copied: true, batch };
}
