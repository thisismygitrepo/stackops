import { debounce, h, icon, tildify, toast } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { createCombo } from "../combo.js";
import { button } from "../widgets.js";
import { formatBytes, plural, relativeTime } from "../words.js";
import { lookAt, noteRecentPath, readPlaces, recentPaths, removeDrop, suggestPaths } from "./api.js";
import { grabDropped, settleDrop } from "./drop.js";
import { openExplorer } from "./explorer.js";

const TYPING_PAUSE_MILLISECONDS = 250;
const QUICK_PLACES = ["working", "home", "desktop", "downloads"];
const RECENT_SHOWN = 3;
const WANTED = { any: "a file or a folder", file: "a file", folder: "a folder" };
const DROP_WORDS = { any: "Drop a file or a folder here", file: "Drop a file here", folder: "Drop a folder here" };
const shown = (path) => tildify(path, state.boot.home);
const lastName = (path) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

function measureWords(found) {
  const changed = found.modified ? `changed ${relativeTime(found.modified)}` : "";
  if (found.kind === "file") return ["File", formatBytes(found.size), changed].filter(Boolean).join(" · ");
  const most = found.capped ? "more than " : "";
  return ["Folder", `${most}${plural(found.files, "file")}`, `${most}${formatBytes(found.size)}`, changed].filter(Boolean).join(" · ");
}

// A place on the machine the page shows, picked in whichever way is at hand: typed with completion from the working folder, the home folder or
// any root; walked to in the explorer; dropped onto the box; or taken from the places and recent picks under it. `kind` is what it takes
// ("any", "file" or "folder") and `purpose` names the recent picks it keeps. `onChange(found)` hears each time the pick settles: `found` is what
// sits there (`{ path, name, kind, size, files, capped, modified }`), or null while nothing fit is picked.
export function createPathPicker({ label, kind = "any", value = "", purpose, placeholder, onChange = () => {} }) {
  let found = null;
  let copy = null;
  let ticket = 0;
  let folderSeen = "";
  const status = h("p", { class: "pick-status", hidden: true });
  const card = h("div", { class: "pick-found", hidden: true });
  const quick = h("div", { class: "pick-quick" });
  const say = (tone, text) => {
    status.hidden = !text;
    status.className = `pick-status ${tone}`;
    status.replaceChildren(tone === "busy" ? h("i", { class: "ring" }) : icon(tone === "bad" ? "alert" : "info", 14), h("span", { text }));
  };

  const combo = createCombo({
    value, label, placeholder: placeholder ?? `Type a path, or pick ${WANTED[kind]}`, glyph: kind === "file" ? "report" : "folder", emptyText: "Nothing here by that name",
    suggest: async (typed) =>
      (await suggestPaths(typed, kind)).entries.map((entry) => ({
        value: entry.value, label: entry.kind === "folder" && !entry.note ? `${entry.name}/` : entry.name, keepOpen: entry.kind === "folder",
        hint: entry.note || [entry.size !== null && formatBytes(entry.size), entry.modified !== null && relativeTime(entry.modified)].filter(Boolean).join(" · "),
        lead: icon(entry.kind === "folder" ? "folder" : "report", 16),
      })),
    onInput: debounce(() => look(), TYPING_PAUSE_MILLISECONDS),
    onPick: () => look(),
  });
  const browse = button({ label: "Browse", glyph: "search", title: `Walk through the folders of ${state.boot.host}`, onclick: () => explore() });
  const drop = h("div", { class: "pick-drop" }, icon("download", 16), h("span", { text: `${DROP_WORDS[kind]}, or paste one into the box` }));

  function paintCard() {
    card.hidden = found === null;
    if (found === null) return;
    const removeCopy = copy && button({ label: "Remove the copy", glyph: "trash", small: true, tone: "ghost", onclick: () => removeDrop(copy.batch).then(() => set(""), (error) => toast(error.message)) });
    card.replaceChildren(
      h("span", { class: "pick-found-glyph" }, icon(found.kind === "folder" ? "folder" : "report", 20)),
      h("div", { class: "pick-found-text" }, h("strong", {}, h("span", { text: found.name || found.path }), copy && h("em", { text: "A copy" })), h("span", { text: measureWords(found) }), h("span", { class: "dim", title: found.path, text: copy ? `Copied to ${shown(found.path)}, since the original was not found on ${state.boot.host}` : shown(found.path) })),
      ...(removeCopy ? [removeCopy] : []),
      button({ label: "Clear", small: true, tone: "ghost", onclick: () => set("") }),
    );
  }

  // Reads what sits at the typed path. The answer that arrives for an earlier text is dropped.
  async function look() {
    const mine = (ticket += 1);
    const typed = combo.input.value.trim();
    if (copy && typed !== copy.path) copy = null;
    const settle = (next, tone, text) => {
      found = next;
      say(tone, text);
      paintCard();
      onChange(found);
    };
    if (typed === "") return settle(null, "", "");
    say("busy", "Looking");
    try {
      const measure = await lookAt(typed);
      if (mine !== ticket) return;
      if (measure.kind === "folder") folderSeen = measure.path;
      if (measure.kind === "missing") settle(null, "bad", `Nothing is at ${shown(measure.path)}.`);
      else if (measure.kind === "other" || (kind !== "any" && measure.kind !== kind)) settle(null, "bad", `This takes ${WANTED[kind]}, and that is ${measure.kind === "other" ? "neither a file nor a folder" : WANTED[measure.kind]}.`);
      else settle(measure, "", "");
    } catch (error) {
      if (mine === ticket) settle(null, "bad", error.message);
    }
  }

  function set(path) {
    combo.setValue(path);
    return look();
  }

  async function explore(start = combo.input.value.trim() || folderSeen) {
    const picked = await openExplorer({ kind, start, purpose });
    if (picked !== null) await set(picked);
  }

  async function take(dropped) {
    element.classList.add("busy");
    try {
      const settled = await settleDrop(dropped, { kind, hints: [folderSeen, ...recentPaths(purpose)].filter(Boolean), say: (text) => say("busy", text) });
      copy = settled.copied ? settled : null;
      await set(settled.path);
    } catch (error) {
      say("bad", error.message);
    }
    element.classList.remove("busy");
  }

  // Any element can be a place to drop onto: the box itself is, and a page hands over its whole surface, so a drop that misses the box still lands.
  function acceptDropsOn(surface) {
    let depth = 0;
    const holdsFiles = (event) => [...(event.dataTransfer?.types ?? [])].some((type) => type === "Files" || type === "text/uri-list");
    const lit = (on) => element.classList.toggle("over", on);
    surface.addEventListener("dragenter", (event) => holdsFiles(event) && (event.preventDefault(), (depth += 1), lit(true)));
    surface.addEventListener("dragover", (event) => holdsFiles(event) && (event.preventDefault(), (event.dataTransfer.dropEffect = "copy")));
    surface.addEventListener("dragleave", () => (depth = Math.max(0, depth - 1)) === 0 && lit(false));
    surface.addEventListener("drop", (event) => {
      if (!holdsFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      depth = 0;
      lit(false);
      take(grabDropped(event.dataTransfer));
    });
  }

  combo.input.addEventListener("paste", (event) => {
    if ((event.clipboardData?.files.length ?? 0) === 0) return;
    event.preventDefault();
    take(grabDropped(event.clipboardData));
  });

  function paintQuick(places) {
    const chip = (text, glyph, title, onclick) => h("button", { class: "pick-chip", type: "button", title, onclick }, icon(glyph, 13), h("span", { text }));
    // A place is a pick in itself where a folder is wanted. Where a file is, it is where the explorer opens.
    quick.replaceChildren(
      ...places.filter((place) => QUICK_PLACES.includes(place.id)).map((place) => chip(place.label, "folder", place.path, () => (kind === "file" ? explore(place.path) : set(place.path)))),
      ...recentPaths(purpose).slice(0, RECENT_SHOWN).map((path) => chip(lastName(path), "clock", `Picked before: ${path}`, () => set(path))),
    );
    quick.hidden = quick.childElementCount === 0;
  }
  readPlaces().then(({ places }) => paintQuick(places), () => (quick.hidden = true));

  const element = h("div", { class: "pick", "data-kind": kind }, h("div", { class: "pick-line" }, combo.element, browse), quick, drop, status, card);
  acceptDropsOn(element);
  if (value) look();
  return {
    element, acceptDropsOn, set,
    read: () => found,
    // For the page to call once the pick was used, so it is offered again next time.
    remember: () => found && noteRecentPath(purpose, found.path),
  };
}
