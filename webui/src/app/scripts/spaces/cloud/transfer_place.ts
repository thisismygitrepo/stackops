import { h, icon } from "../../../../scripts/dom";
import { createCombo } from "../../combo";
import { createPathField } from "../../path_picker/field";
import { button } from "../../widgets";
import { lookThere } from "./transfer_api";
import { openRemoteExplorer } from "./transfer_browse";
import { HERE, USUAL_PLACES } from "./transfer_words";

const SUGGESTIONS = 80;

// The box a place on one machine is named in. On this machine it is the app's own path box. On another machine it is a box that works the
// same way with that machine's folders: its list completes what is typed from the folder being typed in, read over SSH, and Browse walks
// them. Both need the machine to let this page look (`canLook()`); until it does, the box takes typed text and offers the usual places.
// `wants` is what is named, "any" or "folder". `onChange()` hears typing and picks. `sync()` is called when `canLook()` may have changed.
export function createPlaceBox({ machine, wants, label, value, purpose, canLook, onChange }: { machine: string; wants: "any" | "folder"; label: string; value: string; purpose: string; canLook: () => boolean; onChange: () => void }) {
  if (machine === HERE) {
    const field = createPathField({ label, kind: wants, value, purpose, places: true, onInput: () => onChange(), onPick: () => onChange() });
    return { element: field.element, input: field.input, read: () => field.input.value.trim(), write: (text: string) => field.setValue(text), sync: () => {} };
  }

  const usual = (text: string) => USUAL_PLACES.filter(([path]) => path.toLowerCase().startsWith(text.toLowerCase()) && path !== text).map(([path, name]) => ({ value: wants === "folder" ? path : `${path}/`, label: name, hint: path, keepOpen: wants !== "folder", lead: icon("folder", 16) }));
  async function suggest(typed: string) {
    const text = typed.trim() === "~" ? "~/" : typed.trim();
    if (!canLook()) return usual(text);
    // The folder being typed in is what stands before the last slash, and what follows it is the start of a name. No slash yet: the home folder.
    const cut = text.lastIndexOf("/");
    const start = text.slice(cut + 1).toLowerCase();
    const found = await lookThere(machine, cut < 0 ? "~" : text.slice(0, cut) || "/").catch(() => null);
    if (!found?.looked || found.kind !== "folder") return usual(text);
    return found.entries
      .filter((entry) => entry.name.toLowerCase().startsWith(start) && (start.startsWith(".") || !entry.name.startsWith(".")) && (wants === "any" || entry.kind === "folder"))
      .sort((first, second) => (first.kind === second.kind ? first.name.localeCompare(second.name, undefined, { sensitivity: "base" }) : first.kind === "folder" ? -1 : 1))
      .slice(0, SUGGESTIONS)
      .map((entry) => ({ value: `${cut < 0 ? "~/" : text.slice(0, cut + 1)}${entry.name}${entry.kind === "folder" ? "/" : ""}`, label: entry.kind === "folder" ? `${entry.name}/` : entry.name, keepOpen: entry.kind === "folder", lead: icon(entry.kind === "folder" ? "folder" : "report", 16) }));
  }

  const combo = createCombo({
    value, label, glyph: wants === "folder" ? "folder" : "report", placeholder: wants === "folder" ? `Type a folder on ${machine}, or pick one` : `Type a path on ${machine}, or pick a file or a folder`,
    emptyText: "Nothing there by that name", suggest, onInput: () => onChange(), onPick: () => onChange(),
  });
  const browse = button({ label: "Browse", glyph: "search", onclick: () => explore() });
  const write = (text: string) => combo.setValue(text);
  const read = () => combo.input.value.trim();

  async function explore(from = read() || "~") {
    const picked = await openRemoteExplorer({ machine, wants, start: from });
    if (picked === null) return;
    write(picked);
    onChange();
  }

  // A usual place is a pick in itself where a folder is wanted. Where a file may be, it is where to look from.
  function usePlace(path: string) {
    if (wants === "any" && canLook()) return explore(path);
    write(wants === "folder" ? path : `${path}/`);
    onChange();
    if (wants === "any") combo.input.focus();
  }

  function sync() {
    browse.disabled = !canLook();
    browse.title = canLook() ? `Walk through the folders of ${machine}, read over SSH` : `The folders of ${machine} can be walked once it lets this page look. Until then, type the path.`;
  }
  sync();
  const quick = h("div", { class: "pick-quick" }, USUAL_PLACES.map(([path, name]) => h("button", { class: "pick-chip", type: "button", title: `${path} on ${machine}`, onclick: () => usePlace(path) }, icon("folder", 13), h("span", { text: name }))));
  return { element: h("div", { class: "pick" }, h("div", { class: "pick-line" }, combo.element, browse), quick), input: combo.input, read, write, sync };
}
