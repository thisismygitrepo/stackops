import type { PathMeasure } from "../../../api/contracts";
import { debounce, h, icon, tildify, toast } from "../../../scripts/dom";
import { state } from "../../../scripts/state";
import { button } from "../widgets";
import { formatBytes, plural, relativeTime } from "../words";
import { lookAt, noteRecentPath, removeDrop } from "./api";
import { WANTED, createPathField } from "./field";

const TYPING_PAUSE_MILLISECONDS = 250;
const shown = (path: string) => tildify(path, state.boot.home);

function measureWords(found: PathMeasure) {
  const changed = found.modified ? `changed ${relativeTime(found.modified)}` : "";
  if (found.kind === "file") return ["File", formatBytes(found.size), changed].filter(Boolean).join(" · ");
  const most = found.capped ? "more than " : "";
  return ["Folder", `${most}${plural(found.files, "file")}`, `${most}${formatBytes(found.size)}`, changed].filter(Boolean).join(" · ");
}

// A place on the machine the page shows, picked in whichever way is at hand: typed with completion from the working folder, the home folder or
// any root; walked to in the explorer; dropped onto the box; or taken from the places, the folders visited most and the recent picks under it.
// This is the box of `field.js` with a judge of its own: it reads what sits at the path and shows it as a card. `kind` is what it takes
// ("any", "file" or "folder") and `purpose` names the recent picks it keeps. `onChange(found)` hears each time the pick settles: `found` is what
// sits there (`{ path, name, kind, size, files, capped, modified }`), or null while nothing fit is picked.
export function createPathPicker({ label, kind = "any", value = "", purpose, placeholder, onChange }: {
  label: string; kind?: keyof typeof WANTED; value?: string; purpose: string; placeholder?: string; onChange?: (value: PathMeasure | null) => void;
}) {
  let found: PathMeasure | null = null;
  let copy: { path: string; batch: string } | null = null;
  let ticket = 0;
  const card = h("div", { class: "pick-found", hidden: true });
  const field = createPathField({
    label, kind, value, purpose, placeholder, places: true, dropZone: true, remembers: false,
    onInput: debounce(() => look(), TYPING_PAUSE_MILLISECONDS),
    onPick: (path, how) => {
      if (how.by === "drop" && how.copied) copy = { path, batch: how.batch };
      return look();
    },
  });

  function paintCard() {
    card.hidden = found === null;
    if (found === null) return;
    const batch = copy?.batch;
    const removeCopy = batch && button({ label: "Remove the copy", glyph: "trash", small: true, tone: "ghost", onclick: () => removeDrop(batch).then(() => set(""), (error: Error) => toast(error.message)) });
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
    const typed = field.input.value.trim();
    if (copy && typed !== copy.path) copy = null;
    const settle = (next: PathMeasure | null, tone: "" | "bad", text: string) => {
      found = next;
      field.say(tone, text);
      paintCard();
      onChange?.(found);
    };
    if (typed === "") return settle(null, "", "");
    field.say("busy", "Looking");
    try {
      const measure = await lookAt(typed);
      if (mine !== ticket) return;
      if (measure.kind === "folder") field.noteFolder(measure.path);
      if (measure.kind === "missing") settle(null, "bad", `Nothing is at ${shown(measure.path)}.`);
      else if (measure.kind === "other" || (kind !== "any" && measure.kind !== kind)) settle(null, "bad", `This takes ${WANTED[kind]}, and that is ${measure.kind === "other" ? "neither a file nor a folder" : WANTED[measure.kind]}.`);
      else settle(measure, "", "");
    } catch (error) {
      if (mine === ticket) settle(null, "bad", error instanceof Error ? error.message : String(error));
    }
  }

  function set(path: string) {
    field.setValue(path);
    return look();
  }

  field.element.append(card);
  if (value) look();
  return {
    element: field.element, acceptDropsOn: field.acceptDropsOn, set,
    read: () => found,
    // For the page to call once the pick was used, so it is offered again next time.
    remember: () => found && noteRecentPath(purpose, found.path),
  };
}
