import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { button, glyphTile, iconButton, notice, searchInput, skeleton, textBox } from "../../widgets";
import { plural } from "../../words";
import { listFolder } from "./copy_api";
import { rowOf, type RowOptions } from "./copy_rows";
import { joinRemote, kindWords, type CopyOptions, type CopyWay } from "./copy_words";

const ROW_LIMIT = 200;
const FILTER_FROM = 9;

// The cloud side of a copy: which account, and a walk through its folders, read through the server. For an upload the folder on show is
// where things go, and a folder that is not there yet can be named: nothing is made until the upload makes it. For a download a file or a
// folder in the list is picked. A folder's listing is kept while the sheet is open, so going back to it shows at once.
// `start` is `{ remote, folder, chosen }`, `chosen` being the account StackOps uses by default. `onChange` hears every change of `read()`.
export function createRemoteBrowser({ way, remotes, start, onChange }: Pick<CopyOptions, "start" | "onChange"> & {way: CopyWay; remotes: Wire.RemoteView[]}) {
  const kept = new Map<string, Pick<Wire.RemoteListing, "entries" | "capped">>();
  let remote = start.remote;
  let base = start.folder;
  let added: string[] = [];
  let entries: Wire.CloudCopyListingRemoteEntry[] | null = null;
  let capped = false;
  let problem: Error | null = null;
  let loading = false;
  let picked: Wire.CloudCopyListingRemoteEntry | null = null;
  let marked = "";
  let term = "";
  let showAll = false;
  let request: AbortController | null = null;

  const accounts = h("div", { class: "cloud-copy-accounts", role: "group", "aria-label": "Cloud account" });
  const crumbs = h("nav", { class: "cloud-copy-crumbs", "aria-label": "Folder in the cloud" });
  const count = h("span", { class: "cloud-copy-count" });
  const list = h("div", { class: "cloud-copy-list" });
  const filter = searchInput({
    placeholder: "Filter this folder",
    oninput: (value) => {
      term = value.trim().toLowerCase();
      showAll = false;
      paintList();
    },
  });
  const namer = textBox("", {
    placeholder: "Name of the new folder", "aria-label": "Name of the new folder",
    onkeydown: (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.key !== "Enter" && event.key !== "Escape") return;
      // Neither key goes further: Escape must not also close the sheet, and Enter must not also press the button the focus lands on.
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Enter") addFolder();
      else setNaming(false);
    },
  });
  const naming = h("div", { class: "cloud-copy-naming", hidden: true }, namer, button({ label: "Add", small: true, tone: "primary", onclick: () => addFolder() }), button({ label: "Cancel", small: true, tone: "ghost", onclick: () => setNaming(false) }));
  const newFolder = button({ label: "New folder", glyph: "plus", small: true, tone: "ghost", title: "Name a folder that is not there yet. The upload makes it.", onclick: () => setNaming(true) });
  const refresher = iconButton("refresh", "Ask the cloud again", () => open(remote, base, true));
  const actions = h("div", { class: "cloud-copy-box-actions" }, way === "upload" && newFolder, refresher);
  const element = h(
    "div",
    { class: "cloud-copy-remote" },
    accounts,
    h("div", { class: "cloud-copy-box" }, h("div", { class: "cloud-copy-box-head" }, crumbs, count, actions), naming, h("div", { class: "cloud-copy-box-tools" }, filter.element), list, way === "download" && h("p", { class: "cloud-copy-box-foot", text: "Pick a file. A folder opens when you press its name, and its circle takes the whole folder." })),
  );

  const folder = () => [base, ...added].filter(Boolean).join("/");
  const kindOf = (name: string) => remotes.find((item) => item.name === name)?.kind ?? "";
  const settle = () => (paint(), onChange());

  function setNaming(on: boolean) {
    naming.hidden = !on;
    actions.hidden = on;
    namer.value = "";
    if (on) namer.focus();
    else newFolder.focus();
  }

  // What is typed may hold slashes. Its parts that are folders here already are walked into, and only the rest is added as still to be made.
  async function addFolder() {
    let names = namer.value.split("/").map((name) => name.trim()).filter((name) => name !== "" && name !== "." && name !== "..");
    setNaming(false);
    while (added.length === 0 && names.length > 0 && (entries ?? []).some((entry) => entry.kind === "folder" && entry.name === names[0])) {
      await open(remote, joinRemote(base, names[0]));
      names = names.slice(1);
    }
    if (names.length === 0 || (entries === null && added.length === 0)) return;
    added = [...added, ...names];
    settle();
  }

  function paintAccounts() {
    const text = (item: Wire.RemoteView) => h("span", { class: "cloud-copy-account-text" }, h("strong", {}, h("span", { text: item.name }), item.name === start.chosen && remotes.length > 1 && h("em", { text: "Default" })), h("span", { text: kindWords(item.kind) }));
    if (remotes.length === 1) return accounts.replaceChildren(h("div", { class: "cloud-copy-account only" }, glyphTile("globe", 200, 34), text(remotes[0])));
    accounts.replaceChildren(...remotes.map((item) => h("button", { class: "cloud-copy-account", type: "button", title: item.name, "aria-pressed": String(item.name === remote), onclick: () => item.name !== remote && open(item.name, "") }, h("i", { class: "cloud-copy-dot" }), text(item))));
  }

  function paintPath() {
    const parts = base.split("/").filter(Boolean);
    const steps = [
      { label: remote, go: () => open(remote, "") },
      ...parts.map((name, index) => ({ label: name, go: () => open(remote, parts.slice(0, index + 1).join("/")) })),
      ...added.map((name, index) => ({ label: name, fresh: true, go: () => ((added = added.slice(0, index + 1)), settle()) })),
    ];
    const crumb = (step: { label: string; fresh?: boolean; go: () => void }, last: boolean) => (last ? h("span", { class: `cloud-copy-crumb here${step.fresh ? " fresh" : ""}`, "aria-current": "location", text: step.label }) : h("button", { class: `cloud-copy-crumb${step.fresh ? " fresh" : ""}`, type: "button", text: step.label, onclick: step.go }));
    crumbs.replaceChildren(icon("globe", 14), ...steps.flatMap((step, index) => [index > 0 && icon("chevron", 12), crumb(step, index === steps.length - 1)]).filter((node) => node !== false));
  }

  function paintList() {
    const all = added.length > 0 ? [] : (entries ?? []);
    const folders = all.filter((entry) => entry.kind === "folder").length;
    filter.element.hidden = all.length < FILTER_FROM;
    count.textContent = loading ? "Asking the cloud…" : problem || added.length > 0 || all.length === 0 ? "" : [folders > 0 && plural(folders, "folder"), all.length > folders && plural(all.length - folders, "file"), capped && "and more"].filter(Boolean).join(" · ");
    if (problem) {
      const top = base !== "" && button({ label: "Go to the top folder", small: true, tone: "ghost", onclick: () => open(remote, "") });
      return list.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "This folder did not load", body: problem.message, action: h("div", { class: "dialog-actions" }, top, button({ label: "Try again", glyph: "refresh", small: true, onclick: () => open(remote, base, true) })) }));
    }
    if (added.length > 0) return list.replaceChildren(h("p", { class: "cloud-copy-list-note fresh" }, icon("plus", 15), h("span", { text: `${added.length > 1 ? "These folders are" : "This folder is"} not in ${remote} yet. The upload makes ${added.length > 1 ? "them" : "it"}.` })));
    if (entries === null) return list.replaceChildren(...skeleton(3, "row"));
    if (all.length === 0) return list.replaceChildren(h("p", { class: "cloud-copy-list-note" }, icon("folder", 15), h("span", { text: way === "upload" ? "This folder is empty. What you send is the first thing in it." : "This folder is empty, so there is nothing here to download." })));
    const rows = all.filter((entry) => term === "" || entry.name.toLowerCase().includes(term));
    if (rows.length === 0) return list.replaceChildren(h("p", { class: "cloud-copy-list-note" }, icon("search", 15), h("span", { text: "Nothing in this folder has that in its name." })));
    const shown = showAll ? rows : rows.slice(0, ROW_LIMIT);
    const context: RowOptions = { way, term, marked, picked, onEnter: (entry) => open(remote, joinRemote(base, entry.name)), onPick: (entry) => ((picked = picked?.name === entry.name ? null : entry), settle()) };
    // A long folder is cut short so the sheet stays quick; the button brings the rest.
    const more = shown.length < rows.length && h("li", { class: "cloud-copy-more" }, button({ label: `Show all ${rows.length.toLocaleString()}`, small: true, onclick: () => ((showAll = true), paintList()) }));
    list.replaceChildren(h("ul", { class: "cloud-copy-rows" }, shown.map((entry) => rowOf(entry, context)), more));
  }

  function paint() {
    element.classList.toggle("loading", loading);
    newFolder.disabled = entries === null && added.length === 0;
    paintAccounts();
    paintPath();
    paintList();
  }

  // Shows `nextBase` of `nextRemote`: from what is kept of it, or from the cloud when nothing is or `fresh` is asked.
  async function open(nextRemote: string, nextBase: string, fresh: boolean = false): Promise<void> {
    request?.abort();
    request = null;
    filter.input.value = "";
    [remote, base, added, picked, term, showAll, problem] = [nextRemote, nextBase, [], null, "", false, null];
    const held = kept.get(`${remote}\n${base}`);
    if (held && !fresh) {
      ({ entries, capped } = held);
      loading = false;
      return settle();
    }
    const mine = (request = new AbortController());
    entries = null;
    loading = true;
    settle();
    try {
      const got = await listFolder(remote, base, mine.signal);
      if (request !== mine) return;
      ({ entries, capped } = got);
      if (kept.size >= 16) kept.delete(kept.keys().next().value!);
      kept.set(`${remote}\n${base}`, { entries, capped });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (request !== mine) return;
      problem = error;
    }
    request = null;
    loading = false;
    settle();
  }

  paint();
  return {
    element, open,
    read: () => ({ remote, kind: kindOf(remote), folder: folder(), fresh: added.length > 0, entries: added.length > 0 ? [] : entries, picked, problem }),
    // The row to mark as having the name of what is about to arrive, for an upload.
    mark(name: string) {
      if (name === marked) return;
      marked = name;
      paintList();
    },
    // Picks the row of that name, once the folder on show is listed. It says whether there is one.
    pick(name: string) {
      picked = (entries ?? []).find((entry) => entry.name === name) ?? null;
      settle();
      return picked !== null;
    },
    stop() {
      request?.abort();
      request = null;
    },
  };
}
