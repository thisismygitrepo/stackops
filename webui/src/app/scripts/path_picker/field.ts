import type { Frequent, FrequentSuggestion, PathPickerBrowsePlace, Suggestion } from "../../../api/contracts";
import { h, icon, tildify } from "../../../scripts/dom";
import { state } from "../../../scripts/state";
import { createCombo } from "../combo";
import { button } from "../widgets";
import { formatBytes, relativeTime } from "../words";
import { lookAt, noteRecentPath, readPlaces, recentPaths, suggestPaths } from "./api";
import { grabDropped, settleDrop, type DropCopy } from "./drop";
import { scoreMark } from "./places";

const QUICK_PLACES = ["working", "home", "desktop", "downloads"];
const RECENT_SHOWN = 3;
const FREQUENT_SHOWN = 3;
export const WANTED = { any: "a file or a folder", file: "a file", folder: "a folder" };
const DROP_WORDS = { any: "Drop a file or a folder here", file: "Drop a file here", folder: "Drop a folder here" };
const shown = (path: string) => tildify(path, state.boot.home);
const lastName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
const asFolder = (path: string) => `${path}${/[\\/]$/.test(path) ? "" : path.includes("\\") ? "\\" : "/"}`;

type PathPick = { by: "list" | "browse" | "place" | "recent" | "set" } | ({ by: "drop" } & DropCopy);
interface PathOptions {
  label: string;
  kind?: keyof typeof WANTED;
  value?: string;
  purpose?: string;
  placeholder?: string;
  glyph?: string;
  emptyText?: string;
  fresh?: boolean;
  places?: boolean;
  dropZone?: boolean;
  start?: string;
  base?: string;
  remembers?: boolean;
  onInput?: (text: string) => void;
  onPick?: (path: string, how: PathPick) => void | Promise<void>;
}

// One line of the list under the box. A folder visited often comes with its score and says where it is, since it can be anywhere.
function rowOf(entry: Suggestion | FrequentSuggestion) {
  const often = "score" in entry;
  const facts = [entry.size !== null && formatBytes(entry.size), entry.modified !== null && relativeTime(entry.modified)].filter(Boolean).join(" · ");
  return {
    value: entry.value, label: entry.kind === "folder" && !entry.note ? `${entry.name}/` : entry.name, keepOpen: entry.kind === "folder",
    hint: entry.note || facts, lead: icon(often ? "bolt" : entry.kind === "folder" ? "folder" : "report", 16), trail: often && scoreMark(entry.score),
  };
}

// The box every path is typed into, wherever the app asks for one: completion from the working folder, the home folder or any root, with the
// folders visited most and the last picks on offer; a Browse button that opens the explorer; and a file or a folder dropped or pasted onto it.
// It holds text and judges nothing, so the form around it says what it makes of the path. `kind` is what it takes ("any", "file" or "folder"),
// `purpose` names the recent picks it offers, and `fresh` says the path may not be there yet: a folder picked is then where the new thing goes,
// and its name is typed after it. `places` adds the shortcuts under the box and `dropZone` the strip to drop onto, where there is room for them.
// `start` is where the explorer opens while the box is empty, and `base` the folder relative text is read from where that is not the working
// folder. A pick from the explorer or a drop is kept as a recent pick, unless `remembers` is off. `onInput(text)` hears typing. `onPick(path, how)` hears a pick: `how.by` is
// "list", "browse", "place", "recent", "drop" or "set", and a drop that had to be copied over comes with `copied` and its `batch`.
export function createPathField({ label, kind = "any", value = "", purpose = "", placeholder, glyph, emptyText = "Nothing here by that name", fresh = false, places = false, dropZone = false, start = "", base, remembers = true, onInput, onPick }: PathOptions) {
  let seen = "";
  const status = h("p", { class: "pick-status", hidden: true });
  const quick = h("div", { class: "pick-quick", hidden: true });
  const say = (tone: "" | "busy" | "bad" | "info", text: string) => {
    status.hidden = !text;
    status.className = `pick-status ${tone}`;
    status.replaceChildren(tone === "busy" ? h("i", { class: "ring" }) : icon(tone === "bad" ? "alert" : "info", 14), h("span", { text }));
  };
  const recent = (): string[] => recentPaths(purpose).slice(0, RECENT_SHOWN);

  const combo = createCombo({
    value, label, placeholder: placeholder ?? `Type a path, or pick ${WANTED[kind]}`, glyph: glyph ?? (kind === "file" ? "report" : "folder"), emptyText,
    // An empty box offers where to start: the last picks, the working folder, the home folder, the disks and the folders visited most.
    suggest: async (typed) => [
      ...(typed.trim() === "" ? recent().map((path) => ({ value: path, label: lastName(path), hint: `Picked before · ${shown(path)}`, lead: icon("clock", 16) })) : []),
      ...(await suggestPaths(typed, kind, base).catch(() => ({ entries: [] }))).entries.map(rowOf),
    ],
    onInput: (typed) => {
      say("", "");
      onInput?.(typed);
    },
    onPick: (option) => {
      say("", "");
      onPick?.(option.value, { by: "list" });
    },
  });
  const browse = button({ label: "Browse", glyph: "search", title: `Walk through the folders of ${state.boot.host}`, onclick: () => explore() });
  const drop = h("div", { class: "pick-drop" }, icon("download", 16), h("span", { text: `${DROP_WORDS[kind]}, or paste one into the box` }));

  function set(path: string, how: PathPick = { by: "set" }) {
    combo.setValue(path);
    if (remembers && purpose && (how.by === "browse" || how.by === "drop")) noteRecentPath(purpose, path);
    return onPick?.(path, how);
  }

  // A folder as the place for something new: the box then waits for the name to be typed after it.
  async function into(folder: string, by: "place" | "browse") {
    await set(asFolder(folder), { by });
    combo.input.focus();
  }

  async function explore(from = combo.input.value.trim() || seen || start) {
    const { openExplorer } = await import("./explorer");
    const picked = await openExplorer({ kind, start: from, purpose });
    if (picked === null) return;
    say("", "");
    if (fresh && (await lookAt(picked).catch(() => ({ kind: "" }))).kind === "folder") await into(picked, "browse");
    else await set(picked, { by: "browse" });
  }

  // A place is a pick in itself where a folder is wanted. Where a file is, it is where the explorer opens.
  const usePlace = (path: string) => (fresh ? into(path, "place") : kind === "file" ? explore(path) : set(path, { by: "place" }));

  async function take(dropped: ReturnType<typeof grabDropped>) {
    element.classList.add("busy");
    try {
      const settled = await settleDrop(dropped, { kind, hints: [seen, ...recentPaths(purpose)].filter(Boolean), say: (text: string) => say("busy", text) });
      say(settled.copied ? "info" : "", settled.copied ? `Copied to ${shown(settled.path)}, since the original was not found on ${state.boot.host}.` : "");
      await set(settled.path, { by: "drop", ...settled });
    } catch (error) {
      say("bad", error instanceof Error ? error.message : String(error));
    }
    element.classList.remove("busy");
  }

  // Any element can be a place to drop onto: the box itself is, and a page hands over its whole surface, so a drop that misses the box still lands.
  function acceptDropsOn(surface: HTMLElement) {
    let depth = 0;
    const holdsFiles = (event: DragEvent) => event.dataTransfer?.types.some(type => type === "Files" || type === "text/uri-list");
    const lit = (on: boolean) => element.classList.toggle("over", on);
    surface.addEventListener("dragenter", (event) => holdsFiles(event) && (event.preventDefault(), (depth += 1), lit(true)));
    surface.addEventListener("dragover", (event) => event.dataTransfer && holdsFiles(event) && (event.preventDefault(), (event.dataTransfer.dropEffect = "copy")));
    surface.addEventListener("dragleave", () => (depth = Math.max(0, depth - 1)) === 0 && lit(false));
    surface.addEventListener("drop", (event) => {
      if (!holdsFiles(event) || !event.dataTransfer) return;
      event.preventDefault();
      event.stopPropagation();
      depth = 0;
      lit(false);
      take(grabDropped(event.dataTransfer));
    });
  }

  combo.input.addEventListener("paste", (event) => {
    if (!event.clipboardData?.files.length) return;
    event.preventDefault();
    take(grabDropped(event.clipboardData));
  });

  function paintQuick({ places: found, frequent = [] }: { places: PathPickerBrowsePlace[]; frequent?: Frequent[] }) {
    const chip = (text: string, glyph: string, title: string, onclick: () => void) => h("button", { class: "pick-chip", type: "button", title, onclick }, icon(glyph, 13), h("span", { text }));
    quick.replaceChildren(
      ...found.filter((place) => QUICK_PLACES.includes(place.id)).map((place) => chip(place.label, "folder", place.path, () => usePlace(place.path))),
      ...recent().map((path) => chip(lastName(path), "clock", `Picked before: ${path}`, () => set(path, { by: "recent" }))),
      ...frequent.filter((folder) => !recent().includes(folder.path)).slice(0, FREQUENT_SHOWN).map((folder) => chip(folder.label, "bolt", `Visited often: ${folder.path}`, () => usePlace(folder.path))),
    );
    quick.hidden = quick.childElementCount === 0;
  }
  if (places) readPlaces().then(paintQuick, () => {});

  const element = h("div", { class: "pick", "data-kind": kind }, h("div", { class: "pick-line" }, combo.element, browse), places && quick, dropZone && drop, status);
  acceptDropsOn(element);
  return {
    element, input: combo.input, setValue: combo.setValue, set, say, explore, acceptDropsOn,
    // A folder the form knows the path leads to, for the explorer to open at and a dropped file to be looked for in.
    noteFolder: (path: string) => (seen = path),
  };
}
