import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { openDialog } from "../../overlays";
import { button, notice, searchInput, skeleton } from "../../widgets";
import { plural } from "../../words";
import { lookThere } from "./transfer_api";
import { USUAL_PLACES, fromHome, joinPath, lastName, parentOf } from "./transfer_words";
type Listing = Pick<Wire.RemoteLook, "reached" | "kind" | "said" | "entries" | "path" | "home" | "truncated">;

const ROW_LIMIT = 600;
const TITLES = { any: "Choose a file or a folder", folder: "Choose a folder" };
const PLACE_GLYPHS: Record<string, string> = { "~": "home", "~/Desktop": "monitor", "~/Documents": "report", "~/Downloads": "download" };

// The folders of another machine, to walk through and pick from: the path picker's explorer, with each folder read over SSH as it is opened
// (`lookThere`), so it shows names and no sizes. It is drawn with the explorer's own parts, so the two look and work alike. `wants` is what may
// be picked ("any" or "folder") and `start` is where it opens. Resolves to the picked path, written from `~` when it is under the home folder, or null.
export function openRemoteExplorer({ machine, wants, start }: { machine: string; wants: "any" | "folder"; start: string }) {
  const dialog = openDialog({ label: `${TITLES[wants]} on ${machine}`, size: "explorer" });
  let listing: Listing | null = null;
  let marked = "";
  let term = "";
  let hidden = false;
  let ticket = 0;

  const crumbs = h("nav", { class: "pick-crumbs", "aria-label": "Folder" });
  const up = button({ glyph: "up", small: true, title: "Up one folder", onclick: () => listing && parentOf(listing.path) && open(parentOf(listing.path)) });
  const filter = searchInput({ placeholder: "Filter this folder", oninput: (value) => ((term = value.trim().toLowerCase()), paintRows()) });
  const hiddenToggle = h("button", { class: "mini-toggle", type: "button", role: "switch", "aria-checked": "false", onclick: () => ((hidden = !hidden), hiddenToggle.setAttribute("aria-checked", String(hidden)), paintRows()) }, h("i", { class: "switch" }), h("span", { text: "Hidden" }));
  const places = h("aside", { class: "pick-places" }, h("h3", { text: `On ${machine}` }), USUAL_PLACES.map(([path, label]) => h("button", { type: "button", "data-path": path, onclick: () => open(path) }, icon(PLACE_GLYPHS[path], 15), h("span", { text: label }))), h("button", { type: "button", "data-path": "/", onclick: () => open("/") }, icon("server", 15), h("span", { text: "The whole machine" })));
  const rows = h("div", { class: "pick-rows cloud-transfer-rows", role: "listbox", tabindex: "0", "aria-label": "What this folder holds" }, skeleton(6, "row"));
  const target = h("span", { class: "pick-target" });
  const choose = button({ label: "Choose", tone: "primary", onclick: () => finish() });

  const shown = (path: string) => fromHome(path, listing?.home ?? "");
  const entryOf = (name: string) => listing?.entries.find((entry) => entry.name === name);
  const visible = () => (listing?.entries ?? []).filter((entry) => (hidden || !entry.name.startsWith(".")) && entry.name.toLowerCase().includes(term)).sort((first, second) => (first.kind === second.kind ? first.name.localeCompare(second.name, undefined, { sensitivity: "base" }) : first.kind === "folder" ? -1 : 1));
  // What Choose would hand back: the marked row when it may be picked, else the open folder.
  function choice() {
    const entry = entryOf(marked);
    if (listing && entry && (wants === "any" || entry.kind === "folder")) return joinPath(listing.path, entry.name);
    return listing?.kind === "folder" ? listing.path : null;
  }
  const finish = () => choice() !== null && dialog.close(shown(choice()!));

  function paintFoot() {
    const picked = choice();
    target.textContent = picked === null ? "" : `‎${shown(picked)}`;
    choose.disabled = picked === null;
    choose.lastElementChild!.textContent = picked !== null && picked === listing?.path ? "Choose this folder" : "Choose";
  }

  function mark(name: string, reveal: boolean = true) {
    marked = name;
    for (const row of rows.children) row.setAttribute?.("aria-selected", String(row.getAttribute("data-name") === name));
    if (reveal) [...rows.children].find((row) => row.getAttribute("data-name") === name)?.scrollIntoView({ block: "nearest" });
    paintFoot();
  }

  function paintRows() {
    if (!listing) return;
    const folder = listing.path;
    if (listing.kind !== "folder") {
      const closed = listing.kind === "closed";
      const title = !listing.reached ? `${machine} did not answer` : closed ? "This folder is closed" : listing.kind === "missing" ? "Nothing is there" : "This is not a folder";
      const body = !listing.reached ? (listing.said || "Close this and check the machine again.") : closed ? `The account this machine signs in with on ${machine} may not open it.` : "Pick a place on the left to go on from.";
      rows.replaceChildren(notice({ glyph: closed ? "lock" : "alert", title, body }));
      return paintFoot();
    }
    const found = visible();
    const blocked = (entry: Wire.CloudTransferRemoteRemoteEntry) => wants === "folder" && entry.kind === "file";
    rows.replaceChildren(
      ...(found.length === 0 ? [notice({ glyph: term ? "search" : "folder", title: term ? "Nothing here by that name" : "This folder is empty", body: term ? "Try another word, or clear the filter." : !hidden && listing.entries.length > 0 ? "It holds hidden files only. Switch Hidden on to see them." : "" })] : []),
      ...found.slice(0, ROW_LIMIT).map((entry) =>
        h(
          "div",
          { class: `pick-row${entry.name.startsWith(".") ? " faint" : ""}${blocked(entry) ? " blocked" : ""}`, role: "option", "data-name": entry.name, "aria-selected": String(entry.name === marked), onclick: () => mark(entry.name, false), ondblclick: () => (entry.kind === "folder" ? open(joinPath(folder, entry.name)) : !blocked(entry) && (mark(entry.name), finish())) },
          icon(entry.kind === "folder" ? "folder" : "report", 17),
          h("strong", { title: entry.name }, h("span", { text: entry.name })),
        ),
      ),
      ...(listing.truncated ? [h("p", { class: "pick-more", text: `Showing the first ${plural(listing.entries.length, "name")} of this folder. Type the path in the box for anything further down.` })] : []),
    );
    paintFoot();
  }

  function paintCrumbs() {
    if (!listing) return;
    const parts = listing.path.split("/").filter(Boolean);
    crumbs.replaceChildren(h("button", { type: "button", title: "/", onclick: () => open("/") }, icon("server", 14)), ...parts.flatMap((name, index) => [icon("chevron", 12), h("button", { type: "button", text: name, onclick: () => open(`/${parts.slice(0, index + 1).join("/")}`) })]));
    crumbs.scrollLeft = crumbs.scrollWidth;
    up.disabled = parentOf(listing.path) === "";
    for (const place of places.querySelectorAll("button")) place.setAttribute("aria-current", String(fromHome(listing.path, listing.home) === place.dataset.path));
  }

  // Each folder is one sign-in to the other machine, so the list dims while it is on its way. A path that is not a folder leaves the crumbs
  // where they were and says what it is instead.
  async function open(path: string): Promise<void> {
    const mine = (ticket += 1);
    dialog.panel.classList.add("loading");
    const found = await lookThere(machine, path).catch((error: Error): Listing => ({ truncated: false, reached: false, kind: "", said: error.message, entries: [], path: "", home: "" }));
    if (mine !== ticket) return;
    dialog.panel.classList.remove("loading");
    // Opened at a file, it shows the folder the file is in with the file marked; opened at nothing, the home folder.
    if (!listing && found.kind === "file") return open(parentOf(found.path)).then(() => mark(lastName(found.path)));
    if (!listing && found.kind === "missing" && path !== "~") return open("~");
    listing = found.kind === "folder" || !listing ? found : { ...listing, kind: found.kind, reached: found.reached, said: found.said, entries: [] };
    marked = "";
    term = filter.input.value = "";
    if (listing.path) paintCrumbs();
    paintRows();
    rows.scrollTop = 0;
  }

  rows.addEventListener("keydown", (event) => {
    if (!listing || event.metaKey || event.ctrlKey) return;
    const names = visible().slice(0, ROW_LIMIT).map((entry) => entry.name);
    const at = names.indexOf(marked);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") mark(names[Math.max(0, Math.min(names.length - 1, at + (event.key === "ArrowDown" ? 1 : at < 0 ? 0 : -1)))] ?? "");
    else if (event.key === "Enter") entryOf(marked)?.kind === "folder" ? open(joinPath(listing.path, marked)) : finish();
    else if (event.key === "Backspace" && parentOf(listing.path)) open(parentOf(listing.path));
    else return;
    event.preventDefault();
  });

  dialog.body.append(
    h("header", { class: "pick-head" }, h("h2", { text: TITLES[wants] }), h("p", { text: `On ${machine}, read over SSH one folder at a time. Double-click a folder to open it.` })),
    h("div", { class: "pick-bar" }, up, crumbs, filter.element, hiddenToggle),
    h("div", { class: "pick-main" }, places, h("div", { class: "pick-list" }, rows)),
    h("footer", { class: "pick-foot" }, icon(wants === "folder" ? "folder" : "report", 15), target, button({ label: "Cancel", onclick: () => dialog.close(null) }), choose),
  );
  open(start || "~").then(() => rows.focus({ preventScroll: true }));
  return dialog.closed.then((path) => (typeof path === "string" ? path : null));
}
