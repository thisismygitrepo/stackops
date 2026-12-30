import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { openDialog } from "../../overlays";
import { button, notice, searchInput, skeleton, textBox } from "../../widgets";
import { formatBytes, plural, relativeTime } from "../../words";
import { readFolder } from "./sync_api";
import { kindWord } from "./sync_words";

const join = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);
const parentOf = (folder: string) => folder.slice(0, Math.max(folder.lastIndexOf("/"), 0));
const cleanName = (text: string) => text.trim().split("/").map((part) => part.trim()).filter(Boolean).join("/");

// The folders of one cloud, to walk through and pick from. Looking changes nothing there. A folder that is not there yet can be named: the
// sync makes it. `start` is the folder it opens at. Resolves to the picked folder's path ("" is the top of the cloud), or null.
export function openCloudBrowser({ cloud, kind, start }: { cloud: string; kind: string; start: string }) {
  const dialog = openDialog({ label: `Choose a folder in ${cloud}`, size: "cloud-sync-browser" });
  let folder = start;
  let listing: Wire.CloudListing | null = null;
  let term = "";
  let reading: AbortController | null = null;

  const crumbs = h("nav", { class: "cloud-sync-crumbs", "aria-label": "Folder" });
  const up = button({ glyph: "up", small: true, title: "Up one folder", onclick: () => open(parentOf(folder)) });
  const filter = searchInput({ placeholder: "Filter this folder", oninput: (value) => ((term = value.trim().toLowerCase()), paintRows()) });
  const rows = h("div", { class: "cloud-sync-rows" }, skeleton(5, "row"));
  const fresh = textBox("", { placeholder: "Or name a new folder here", "aria-label": "A new folder in the folder that is open", oninput: () => paintFoot() });
  const target = h("span", { class: "cloud-sync-target" });
  const choose = button({ label: "Choose this folder", tone: "primary", onclick: () => finish() });

  const choice = () => (cleanName(fresh.value) ? join(folder, cleanName(fresh.value)) : folder);
  const finish = () => !choose.disabled && dialog.close(choice());

  function paintFoot() {
    const named = cleanName(fresh.value) !== "";
    // The mark in front keeps a path that is cut on the left reading left to right.
    target.textContent = choice() === "" ? `The whole of ${cloud}` : `\u200e${cloud}:${choice()}`;
    target.title = `${cloud}:${choice()}`;
    choose.lastElementChild!.textContent = named ? "Choose the new folder" : "Choose this folder";
    choose.disabled = listing === null && !named;
  }

  function paintCrumbs() {
    const parts = folder.split("/").filter(Boolean);
    crumbs.replaceChildren(
      h("button", { type: "button", title: `The top of ${cloud}`, onclick: () => open("") }, icon("globe", 14), h("span", { text: cloud })),
      ...parts.flatMap((name, index) => [icon("chevron", 12), h("button", { type: "button", text: name, onclick: () => open(parts.slice(0, index + 1).join("/")) })]),
    );
    crumbs.scrollLeft = crumbs.scrollWidth;
    up.disabled = folder === "";
  }

  function paintRows() {
    if (!listing) return;
    if (listing.missing) return void rows.replaceChildren(notice({ glyph: "plus", title: "This folder is not there yet", body: `Nothing is at ${cloud}:${folder}. Choose it all the same and the sync makes it, or go up and pick one that is there.` }));
    const shown = listing.entries.filter((entry) => entry.name.toLowerCase().includes(term));
    rows.replaceChildren(
      ...(shown.length === 0 ? [notice({ glyph: term ? "search" : "folder", title: term ? "Nothing here by that name" : "This folder is empty", body: term ? "Try another word, or clear the filter." : "It can still be chosen." })] : []),
      ...shown.map((entry) =>
        entry.folder
          ? h("button", { class: "cloud-sync-row", type: "button", title: `Open ${entry.name}`, onclick: () => open(join(folder, entry.name)) }, icon("folder", 17), h("strong", { text: entry.name }), h("span", { class: "dim", text: entry.modified ? relativeTime(entry.modified) : "" }), icon("chevron", 13))
          : h("div", { class: "cloud-sync-row file" }, icon("report", 17), h("strong", { text: entry.name }), h("span", { class: "dim num", text: entry.size === null ? "" : formatBytes(entry.size) })),
      ),
      ...(listing.cut ? [h("p", { class: "cloud-sync-more", text: `Showing the first ${plural(listing.entries.length, "name")}. Filter to find the rest.` })] : []),
    );
  }

  async function open(path: string) {
    reading?.abort();
    const mine = (reading = new AbortController());
    folder = path;
    listing = null;
    term = filter.input.value = "";
    fresh.value = "";
    paintCrumbs();
    paintFoot();
    dialog.panel.classList.add("loading");
    try {
      const found = await readFolder(cloud, path, mine.signal);
      if (reading !== mine) return;
      listing = found;
      paintRows();
      rows.scrollTop = 0;
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (reading !== mine) return;
      rows.replaceChildren(notice({ glyph: "alert", tone: "bad", title: `${cloud} did not show this folder`, body: error.message, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => open(path) }) }));
    }
    dialog.panel.classList.remove("loading");
    paintFoot();
  }

  fresh.addEventListener("keydown", (event) => event.key === "Enter" && finish());
  dialog.closed.then(() => reading?.abort());
  dialog.body.append(
    h("header", { class: "cloud-sync-browser-head" }, h("h2", { text: `Choose a folder in ${cloud}` }), h("p", { text: `${kindWord(kind)}. Looking through it changes nothing. Click a folder to open it.` })),
    h("div", { class: "cloud-sync-browser-bar" }, up, crumbs, filter.element),
    rows,
    h("footer", { class: "cloud-sync-browser-foot" }, h("span", { class: "cloud-sync-target-line" }, icon("folder", 15), target), fresh, button({ label: "Cancel", onclick: () => dialog.close(null) }), choose),
  );
  open(start);
  return dialog.closed.then((path) => (typeof path === "string" ? path : null));
}
