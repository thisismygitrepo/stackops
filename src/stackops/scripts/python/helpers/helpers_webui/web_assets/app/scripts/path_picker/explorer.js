import { h, icon, tildify, toast } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { openDialog } from "../overlays.js";
import { button, notice, searchInput, skeleton } from "../widgets.js";
import { formatBytes, plural, relativeTime } from "../words.js";
import { listFolder, readPlaces, recentPaths } from "./api.js";

const ROW_LIMIT = 1500;
const TYPE_AHEAD_MILLISECONDS = 800;
const PLACE_GLYPHS = { working: "terminal", home: "home", desktop: "monitor", documents: "report", downloads: "download", dropped: "layers", root: "server" };
const TITLES = { any: "Choose a file or a folder", file: "Choose a file", folder: "Choose a folder" };
const COLUMNS = [["name", "Name"], ["size", "Size"], ["modified", "Changed"]];
const SCORE_TITLE = "How often and how lately this folder was visited, as zoxide keeps count";
const shown = (path) => tildify(path, state.boot.home);
const join = (folder, name) => `${folder}${/[\\/]$/.test(folder) ? "" : folder.includes("\\") ? "\\" : "/"}${name}`;

// The number zoxide keeps for a folder visited often: every visit adds to it, and it fades as the visits get old.
export const scoreMark = (score) => h("span", { class: "pick-score", title: SCORE_TITLE }, icon("bolt", 11), h("span", { text: Math.round(score).toLocaleString() }));

// The folders of the machine the page shows, to walk through and pick from. `kind` is what may be picked, `start` is where it opens (a file
// opens the folder it is in, with the file marked) and `purpose` names whose recent picks are offered. Resolves to the picked path, or null.
export function openExplorer({ kind, start, purpose }) {
  const dialog = openDialog({ label: TITLES[kind], size: "explorer" });
  let listing = null;
  let marked = "";
  let term = "";
  let hidden = false;
  let sort = { key: "name", down: false };
  let ticket = 0;
  let typed = { text: "", at: 0 };

  const crumbs = h("nav", { class: "pick-crumbs", "aria-label": "Folder" });
  const up = button({ glyph: "up", small: true, title: "Up one folder", onclick: () => listing?.parent && open(listing.parent) });
  const filter = searchInput({ placeholder: "Filter this folder", oninput: (value) => ((term = value.trim().toLowerCase()), paintRows()) });
  const hiddenToggle = h("button", { class: "mini-toggle", type: "button", role: "switch", "aria-checked": "false", onclick: () => ((hidden = !hidden), hiddenToggle.setAttribute("aria-checked", String(hidden)), paintRows()) }, h("i", { class: "switch" }), h("span", { text: "Hidden" }));
  const places = h("aside", { class: "pick-places" });
  const head = h("div", { class: "pick-columns" }, COLUMNS.map(([key, label]) => h("button", { type: "button", "data-key": key, onclick: () => ((sort = { key, down: sort.key === key && !sort.down }), paintRows()) }, h("span", { text: label }), icon("down", 12))));
  const rows = h("div", { class: "pick-rows", role: "listbox", tabindex: "0", "aria-label": "What this folder holds" }, skeleton(6, "row"));
  const target = h("span", { class: "pick-target" });
  const choose = button({ label: "Choose", tone: "primary", onclick: () => finish() });

  const entryOf = (name) => listing?.entries.find((entry) => entry.name === name);
  // What Choose would hand back: the marked row when it is of the wanted kind, else the open folder when a folder may be picked.
  function choice() {
    const entry = entryOf(marked);
    if (entry && (kind === "any" || entry.kind === kind)) return join(listing.path, entry.name);
    return kind === "file" || !listing ? null : listing.path;
  }
  const finish = () => choice() !== null && dialog.close(choice());

  function paintFoot() {
    const picked = choice();
    const entry = entryOf(marked);
    // The mark in front keeps a path that is cut on the left reading left to right, so its first sign stays where it belongs.
    target.textContent = picked === null ? "Pick a file from the list" : `\u200e${shown(picked)}`;
    target.title = picked ?? "";
    choose.disabled = picked === null;
    choose.lastElementChild.textContent = picked === null || (entry && picked !== listing.path) ? "Choose" : "Choose this folder";
  }

  function visible() {
    const kept = listing.entries.filter((entry) => (hidden || !entry.hidden) && entry.name.toLowerCase().includes(term));
    const order = sort.down ? -1 : 1;
    const value = (entry) => (sort.key === "name" ? entry.name.toLowerCase() : (entry[sort.key] ?? -1));
    return kept.sort((first, second) => (first.kind === "folder") === (second.kind === "folder") ? (value(first) < value(second) ? -order : value(first) > value(second) ? order : 0) : first.kind === "folder" ? -1 : 1);
  }

  function mark(name, reveal = true) {
    marked = name;
    for (const row of rows.children) row.setAttribute?.("aria-selected", String(row.dataset.name === name));
    if (reveal) [...rows.children].find((row) => row.dataset.name === name)?.scrollIntoView({ block: "nearest" });
    paintFoot();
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
          { class: `pick-row${entry.hidden ? " faint" : ""}${blocked(entry) ? " blocked" : ""}`, role: "option", "data-name": entry.name, "aria-selected": String(entry.name === marked), onclick: () => mark(entry.name, false), ondblclick: () => (entry.kind === "folder" ? open(join(listing.path, entry.name)) : !blocked(entry) && (mark(entry.name), finish())) },
          icon(entry.kind === "folder" ? "folder" : "report", 17),
          h("strong", { title: entry.name }, h("span", { text: entry.name }), entry.link && h("em", { text: "link" })),
          h("span", { class: "num", text: entry.size === null ? "" : formatBytes(entry.size) }),
          h("span", { text: entry.modified === null ? "" : relativeTime(entry.modified) }),
        ),
      ),
      ...(found.length > ROW_LIMIT || listing.truncated ? [h("p", { class: "pick-more", text: `Showing the first ${plural(Math.min(found.length, ROW_LIMIT), "name")}. Filter to find the rest.` })] : []),
    );
    paintFoot();
  }

  function paintCrumbs() {
    const windows = listing.path.includes("\\");
    const parts = listing.path.split(windows ? "\\" : "/").filter(Boolean);
    const steps = parts.map((name, index) => ({ name, path: windows ? `${parts.slice(0, index + 1).join("\\")}${index === 0 ? "\\" : ""}` : `/${parts.slice(0, index + 1).join("/")}` }));
    crumbs.replaceChildren(...(windows ? [] : [h("button", { type: "button", title: "/", onclick: () => open("/") }, icon("server", 14))]), ...steps.flatMap((step) => [icon("chevron", 12), h("button", { type: "button", title: step.path, text: step.name, onclick: () => open(step.path) })]));
    crumbs.scrollLeft = crumbs.scrollWidth;
    up.disabled = listing.parent === null;
    for (const place of places.querySelectorAll("button")) place.setAttribute("aria-current", String(place.dataset.path === listing.path));
  }

  async function open(path) {
    const mine = (ticket += 1);
    dialog.panel.classList.add("loading");
    try {
      const found = await listFolder(path);
      if (mine !== ticket) return;
      listing = found;
      marked = found.chosen;
      term = filter.input.value = "";
      paintCrumbs();
      paintRows();
      rows.scrollTop = 0;
      if (marked) mark(marked);
      if (found.missing) toast(`Nothing is at ${shown(found.missing)}. This is the nearest folder above it.`, "info");
    } catch (error) {
      if (mine === ticket) toast(error.message);
    }
    if (mine === ticket) dialog.panel.classList.remove("loading");
  }

  rows.addEventListener("keydown", (event) => {
    if (!listing || event.metaKey || event.ctrlKey) return;
    const names = visible().slice(0, ROW_LIMIT).map((entry) => entry.name);
    const at = names.indexOf(marked);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") mark(names[Math.max(0, Math.min(names.length - 1, at + (event.key === "ArrowDown" ? 1 : at < 0 ? 0 : -1)))] ?? "");
    else if (event.key === "Enter") entryOf(marked)?.kind === "folder" ? open(join(listing.path, marked)) : finish();
    else if (event.key === "Backspace" || (event.altKey && event.key === "ArrowUp")) listing.parent && open(listing.parent);
    else if (event.key.length === 1 && event.key !== " ") {
      // Typing a name jumps to it, as in a file manager: letters typed in quick succession are read as one prefix.
      const now = Date.now();
      typed = { text: (now - typed.at < TYPE_AHEAD_MILLISECONDS ? typed.text : "") + event.key.toLowerCase(), at: now };
      const hit = names.find((name) => name.toLowerCase().startsWith(typed.text));
      if (hit) mark(hit);
    } else return;
    event.preventDefault();
  });

  const placeButton = (path, label, glyph, mark) => h("button", { type: "button", "data-path": path, title: path, onclick: () => open(path) }, icon(glyph, 15), h("span", { text: label }), mark);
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

  dialog.body.append(
    h("header", { class: "pick-head" }, h("h2", { text: TITLES[kind] }), h("p", { text: `On ${state.boot.host}. Double-click a folder to open it.` })),
    h("div", { class: "pick-bar" }, up, crumbs, filter.element, hiddenToggle),
    h("div", { class: "pick-main" }, places, h("div", { class: "pick-list" }, head, rows)),
    h("footer", { class: "pick-foot" }, icon(kind === "file" ? "report" : "folder", 15), target, button({ label: "Cancel", onclick: () => dialog.close(null) }), choose),
  );
  open(start || ".").then(() => rows.focus({ preventScroll: true }));
  return dialog.closed.then((path) => (typeof path === "string" ? path : null));
}
