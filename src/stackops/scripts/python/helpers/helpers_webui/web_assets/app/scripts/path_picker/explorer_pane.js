import { h, icon, toast } from "/assets/scripts/dom.js";
import { button, notice, searchInput, skeleton } from "../widgets.js";
import { formatBytes, plural, relativeTime } from "../words.js";
import { joinPath as join, keepPreviewWanted, listFolder, previewWanted, readPlaces, recentPaths } from "./api.js";
import { createPreview } from "./preview.js";

const ROW_LIMIT = 1500;
const TYPE_AHEAD_MILLISECONDS = 800;
const PLACE_GLYPHS = { working: "terminal", home: "home", desktop: "monitor", documents: "report", downloads: "download", dropped: "layers", root: "server" };
const COLUMNS = [["name", "Name"], ["size", "Size"], ["modified", "Changed"]];
const SCORE_TITLE = "How often and how lately this folder was visited, as zoxide keeps count";

// The number zoxide keeps for a folder visited often: every visit adds to it, and it fades as the visits get old.
export const scoreMark = (score) => h("span", { class: "pick-score", title: SCORE_TITLE }, icon("bolt", 11), h("span", { text: Math.round(score).toLocaleString() }));

// The folders of the machine the page shows, to walk through: the places on the left, the open folder in the middle and, beside it, what
// the marked row holds. The picker's dialog and the Explorer page are both built from it. `kind` is what may be picked ("any", "file" or
// "folder") and `purpose` names whose recent picks are offered. `travel(path)` is how it goes to another folder, for a page that keeps the
// folder in its address; without it the pane opens the folder itself. `onMark()` hears every change of what is open or marked, `onPick()`
// a row that was chosen outright (a double-click or Enter on a file), `onExpand(target)` a file asked for large, and `onPreview(wanted)`
// the preview being switched on or off. `bar` and `main` are its two parts, for whoever lays it out.
export function createExplorerPane({ kind, purpose, travel, onMark, onPick, onExpand, onPreview }) {
  let listing = null;
  let marked = "";
  let term = "";
  let hidden = false;
  let previewing = previewWanted();
  let sort = { key: "name", down: false };
  let ticket = 0;
  let typed = { text: "", at: 0 };

  const go = (path) => (travel ? travel(path) : open(path));
  const mini = (label, on, onclick) => h("button", { class: "mini-toggle", type: "button", role: "switch", "aria-checked": String(on), onclick }, h("i", { class: "switch" }), h("span", { text: label }));
  const crumbs = h("nav", { class: "pick-crumbs", "aria-label": "Folder" });
  const up = button({ glyph: "up", small: true, title: "Up one folder", onclick: () => listing?.parent && go(listing.parent) });
  const filter = searchInput({ placeholder: "Filter this folder", oninput: (value) => ((term = value.trim().toLowerCase()), paintRows()) });
  const hiddenToggle = mini("Hidden", hidden, () => ((hidden = !hidden), hiddenToggle.setAttribute("aria-checked", String(hidden)), paintRows(), paintPreview()));
  const previewToggle = mini("Preview", previewing, () => {
    previewing = !previewing;
    keepPreviewWanted(previewing);
    previewToggle.setAttribute("aria-checked", String(previewing));
    paintPreview();
    onPreview?.(previewing);
  });
  const places = h("aside", { class: "pick-places" });
  const head = h("div", { class: "pick-columns" }, COLUMNS.map(([key, label]) => h("button", { type: "button", "data-key": key, onclick: () => ((sort = { key, down: sort.key === key && !sort.down }), paintRows()) }, h("span", { text: label }), icon("down", 12))));
  const rows = h("div", { class: "pick-rows", role: "listbox", tabindex: "0", "aria-label": "What this folder holds" }, skeleton(6, "row"));
  const preview = createPreview({ onOpen: go, onExpand, onClose: null });
  const bar = h("div", { class: "pick-bar" }, up, crumbs, filter.element, hiddenToggle, previewToggle);
  const main = h("div", { class: "pick-main" }, places, h("div", { class: "pick-list" }, head, rows), preview.element);

  const entryOf = (name) => listing?.entries.find((entry) => entry.name === name);
  // The marked row as the preview takes it, or nothing.
  function target() {
    const entry = entryOf(marked);
    return entry ? { path: join(listing.path, entry.name), name: entry.name, kind: entry.kind, size: entry.size, modified: entry.modified, hidden } : null;
  }
  // What choosing would hand back: the marked row when it is of the wanted kind, else the open folder when a folder may be picked.
  function choice() {
    const entry = entryOf(marked);
    if (entry && (kind === "any" || entry.kind === kind)) return join(listing.path, entry.name);
    return kind === "file" || !listing ? null : listing.path;
  }

  function paintPreview() {
    main.classList.toggle("previewing", previewing);
    preview.element.hidden = !previewing;
    preview.show(previewing ? target() : null);
  }

  function visible() {
    const kept = listing.entries.filter((entry) => (hidden || !entry.hidden) && entry.name.toLowerCase().includes(term));
    const order = sort.down ? -1 : 1;
    const value = (entry) => (sort.key === "name" ? entry.name.toLowerCase() : (entry[sort.key] ?? -1));
    return kept.sort((first, second) => (first.kind === "folder") === (second.kind === "folder") ? (value(first) < value(second) ? -order : value(first) > value(second) ? order : 0) : first.kind === "folder" ? -1 : 1);
  }

  function mark(name, reveal = true) {
    const moved = name !== marked;
    marked = name;
    for (const row of rows.children) row.setAttribute?.("aria-selected", String(row.dataset.name === name));
    if (reveal) [...rows.children].find((row) => row.dataset.name === name)?.scrollIntoView({ block: "nearest" });
    if (moved) paintPreview();
    onMark?.();
  }

  function paintRows() {
    for (const column of head.children) column.setAttribute("aria-sort", column.dataset.key !== sort.key ? "none" : sort.down ? "descending" : "ascending");
    if (listing.problem) return void rows.replaceChildren(notice({ glyph: "lock", title: "This folder is closed", body: listing.problem }));
    const found = visible();
    const blocked = (entry) => entry.kind === "other" || (kind === "folder" && entry.kind === "file");
    rows.replaceChildren(
      ...(found.length === 0 ? [notice({ glyph: term ? "search" : "folder", title: term ? "Nothing here by that name" : "This folder is empty", body: term ? "Try another word, or clear the filter." : !hidden && listing.entries.length > 0 ? "It holds hidden files only. Switch Hidden on to see them." : "" })] : []),
      ...found.slice(0, ROW_LIMIT).map((entry) =>
        h(
          "div",
          { class: `pick-row${entry.hidden ? " faint" : ""}${blocked(entry) ? " blocked" : ""}`, role: "option", "data-name": entry.name, "aria-selected": String(entry.name === marked), onclick: () => mark(entry.name, false), ondblclick: () => (entry.kind === "folder" ? go(join(listing.path, entry.name)) : !blocked(entry) && (mark(entry.name), onPick?.())) },
          icon(entry.kind === "folder" ? "folder" : "report", 17),
          h("strong", { title: entry.name }, h("span", { text: entry.name }), entry.link && h("em", { text: "link" })),
          h("span", { class: "num", text: entry.size === null ? "" : formatBytes(entry.size) }),
          h("span", { text: entry.modified === null ? "" : relativeTime(entry.modified) }),
        ),
      ),
      ...(found.length > ROW_LIMIT || listing.truncated ? [h("p", { class: "pick-more", text: `Showing the first ${plural(Math.min(found.length, ROW_LIMIT), "name")}. Filter to find the rest.` })] : []),
    );
    onMark?.();
  }

  function paintCrumbs() {
    const windows = listing.path.includes("\\");
    const parts = listing.path.split(windows ? "\\" : "/").filter(Boolean);
    const steps = parts.map((name, index) => ({ name, path: windows ? `${parts.slice(0, index + 1).join("\\")}${index === 0 ? "\\" : ""}` : `/${parts.slice(0, index + 1).join("/")}` }));
    crumbs.replaceChildren(...(windows ? [] : [h("button", { type: "button", title: "/", onclick: () => go("/") }, icon("server", 14))]), ...steps.flatMap((step) => [icon("chevron", 12), h("button", { type: "button", title: step.path, text: step.name, onclick: () => go(step.path) })]));
    crumbs.scrollLeft = crumbs.scrollWidth;
    up.disabled = listing.parent === null;
    for (const place of places.querySelectorAll("button")) place.setAttribute("aria-current", String(place.dataset.path === listing.path));
  }

  async function open(path) {
    const mine = (ticket += 1);
    main.classList.add("loading");
    try {
      const found = await listFolder(path);
      if (mine !== ticket) return;
      listing = found;
      marked = found.chosen;
      term = filter.input.value = "";
      paintCrumbs();
      paintRows();
      rows.scrollTop = 0;
      if (marked) [...rows.children].find((row) => row.dataset.name === marked)?.scrollIntoView({ block: "nearest" });
      paintPreview();
      if (found.missing) toast(`Nothing is at ${found.missing}. This is the nearest folder above it.`, "info");
    } catch (error) {
      if (mine === ticket) toast(error.message);
    }
    if (mine === ticket) main.classList.remove("loading");
  }

  rows.addEventListener("keydown", (event) => {
    if (!listing || event.metaKey || event.ctrlKey) return;
    const names = visible().slice(0, ROW_LIMIT).map((entry) => entry.name);
    const at = names.indexOf(marked);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") mark(names[Math.max(0, Math.min(names.length - 1, at + (event.key === "ArrowDown" ? 1 : at < 0 ? 0 : -1)))] ?? "");
    else if (event.key === "Enter") entryOf(marked)?.kind === "folder" ? go(join(listing.path, marked)) : onPick?.();
    else if (event.key === "Backspace" || (event.altKey && event.key === "ArrowUp")) listing.parent && go(listing.parent);
    // As in a file manager, the space bar shows the marked file large.
    else if (event.key === " ") entryOf(marked)?.kind === "file" && onExpand?.(target());
    else if (event.key.length === 1) {
      // Typing a name jumps to it, as in a file manager: letters typed in quick succession are read as one prefix.
      const now = Date.now();
      typed = { text: (now - typed.at < TYPE_AHEAD_MILLISECONDS ? typed.text : "") + event.key.toLowerCase(), at: now };
      const hit = names.find((name) => name.toLowerCase().startsWith(typed.text));
      if (hit) mark(hit);
    } else return;
    event.preventDefault();
  });

  const placeButton = (path, label, glyph, score) => h("button", { type: "button", "data-path": path, title: path, onclick: () => go(path) }, icon(glyph, 15), h("span", { text: label }), score);
  // `frequent` are the folders visited most, on a machine that has zoxide. A server started before they were added answers without them.
  readPlaces().then(({ places: found, frequent = [] }) => {
    const recent = recentPaths(purpose);
    places.replaceChildren(
      h("h3", { text: "Places" }), ...found.filter((place) => !place.id.startsWith("volume:") && place.id !== "root").map((place) => placeButton(place.path, place.label, PLACE_GLYPHS[place.id])),
      h("h3", { text: "Disks" }), ...found.filter((place) => place.id.startsWith("volume:") || place.id === "root").map((place) => placeButton(place.path, place.label, "server")),
      ...(recent.length > 0 ? [h("h3", { text: "Recent" }), ...recent.map((path) => placeButton(path, path.split(/[\\/]/).filter(Boolean).at(-1) ?? path, "clock"))] : []),
      ...(frequent.length > 0 ? [h("h3", { text: "Often visited" }), ...frequent.map((folder) => placeButton(folder.path, folder.label, "bolt", scoreMark(folder.score)))] : []),
    );
    if (listing) paintCrumbs();
  }, (error) => toast(error.message));

  paintPreview();
  return { bar, main, rows, open, choice, target, listing: () => listing, previewing: () => previewing };
}
