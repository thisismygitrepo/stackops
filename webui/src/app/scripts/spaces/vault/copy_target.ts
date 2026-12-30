import { type CopyTarget, capital, fileWords } from "./copy_words";
import { type DomChild, debounce, h, icon, tildify } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { HttpError, state } from "../../../../scripts/state";
import { createPathField } from "../../path_picker/field";
import { formatBytes, plural, relativeTime } from "../../words";
import { readTarget } from "./copy_api";
import { mark } from "./tools_kit";
import { olderServer } from "../../server_restart";

const CHECK_DELAY_MILLISECONDS = 300;
const NEW_FILE = "~/vault-copy.json";
// What can be done with a vault file that is already at the place, each with what becomes of what it holds.
const WAYS = [
  ["append", "plus", "Add to it", "Keeps what it holds. The chosen logins go in after."],
  ["overwrite", "refresh", "Replace it", "Removes what it holds. Only the chosen logins remain."],
];
const BLOCKS = {
  folder: (blocker: string) => `You are not allowed to write in ${blocker}. Choose another place.`,
  file: (blocker: string) => `You are not allowed to change ${blocker}. Choose another place.`,
  "not-folder": (blocker: string) => `${blocker} is a file, not a folder, so nothing can be put inside it. Choose another place.`,
};
const short = (path: string) => tildify(path, state.boot.home);

// Where the copy goes: a path to type or pick, the places most copies go to as shortcuts, and under it what stands at that place now and
// what the copy does there. `read()` gives the path, what the server found there, how a file already there is treated, and whether the copy
// can be made. With no `path` handed over the copy starts as a new file in the home folder, under a name nothing has yet.
export function createTargetField({ path, conflict, onChange }: { path: string; conflict: string; onChange(): void }) {
  let from: CopyTarget | null = null;
  let target: Wire.VaultSubsetTarget | null = null;
  let trouble = "";
  let choice = conflict;
  // The file the choice was made for. A choice does not follow the person to another file: replacing is only ever said of the file in view.
  let choiceFor: string | null = null;
  let fresh = path === "";
  let asked: AbortController | null = null;
  // The copy is a file that may not be there yet: a folder picked is where it goes, and its name is typed after the folder.
  const combo = createPathField({
    value: path || NEW_FILE, placeholder: "A file name, such as ~/vault-copy.json", label: "Where the copy goes", fresh: true, purpose: "vault-copy", start: "~/",
    onInput: () => look(true),
    onPick: () => look(true),
  });
  const shortcuts = h("div", { class: "vault-copy-shortcuts" });
  const standing = h("div", { class: "vault-copy-standing", role: "status" });
  const element = h("div", { class: "vault-copy-target" }, combo.element, shortcuts, standing);

  // `suggestion` says the name is only proposed, so one that is taken gives way to a free one beside it.
  function go(place: string, way = "", suggestion = false) {
    combo.setValue(short(place));
    // A long path is shown from its end, where the file's name is.
    combo.input.scrollLeft = combo.input.scrollWidth;
    choice = way;
    choiceFor = null;
    fresh = suggestion;
    look(!suggestion);
  }
  const offer = (label: string, place: string) => h("button", { class: "vault-copy-offer", type: "button", onclick: () => go(place) }, icon("arrow", 13), h("span", { text: label }));

  function choose(way: string) {
    const held = standing.contains(document.activeElement);
    choice = way;
    choiceFor = target?.path ?? null;
    paint();
    if (held) standing.querySelector<HTMLElement>(`[data-way="${way}"]`)?.focus();
    onChange();
  }

  function paint() {
    const line = (tone: string, text: string, ...extra: DomChild[]) => standing.replaceChildren(mark(tone), h("div", {}, h("p", { text }), ...extra.filter(Boolean)));
    if (!from) return line("idle", "What happens at this place is shown once there is a file to copy from.");
    if (trouble) return line("bad", trouble);
    if (!target) return line("busy", "Looking at that place");
    const shown = short(target.path);
    const beside = target.free_name && offer(`Write a new file beside it instead, ${target.free_name.split(/[\\/]/).at(-1)}`, target.free_name);
    if (target.state === "same") return line("bad", "That is the file the logins are taken from. Choose another place.");
    if (target.state === "folder") return line("note", `${shown} is a folder. The copy needs a file name inside it.`, offer(`Use ${short(target.inside)}`, target.inside));
    if (target.block) return line("bad", BLOCKS[target.block](short(target.blocker)), target.block === "file" && beside);
    if (target.state === "free") return line("good", `${target.listed ? `${capital(fileWords(target.listed))} is not there yet. The copy starts it` : `A new file is written at ${shown}`}.${target.makes ? ` The folder ${short(target.makes)} is made for it.` : ""} Only you can read it.`);
    if (target.state === "other") return line("warn", `A file that is not a vault file is already at ${shown} (${formatBytes(target.size)}, changed ${relativeTime(target.modified!)}). The copy replaces it.`, beside);
    const there = target.listed ? `${capital(fileWords(target.listed))} holds ${plural(target.holds.length, "login")}` : `A vault file with ${plural(target.holds.length, "login")} is already at ${shown}`;
    if (!target.same_version) return line("warn", `${there}. It was written for another version of the vault, so nothing can be added to it. The copy replaces it.`, beside);
    const ways = h(
      "div",
      { class: "vault-copy-ways", role: "group", "aria-label": "What the copy does to the file that is there" },
      WAYS.map(([id, glyph, title, effect]) => h("button", { class: "vault-copy-way", type: "button", "data-way": id, "aria-pressed": String(choice === id), onclick: () => choose(id) }, icon(glyph, 16), h("span", {}, h("strong", { text: title }), h("span", { text: effect })))),
    );
    line(choice === "overwrite" ? "warn" : choice === "append" ? "good" : "note", `${there}.${choice ? "" : " Say what the copy does to it."}`, ways, !target.listed && beside);
  }

  const ask = debounce(async () => {
    asked?.abort();
    // The file to copy from can have gone in the moment this waited.
    if (!from) return;
    const mine = (asked = new AbortController());
    try {
      const answer = await readTarget(from, combo.input.value.trim(), mine.signal);
      if (mine.signal.aborted) return;
      if (fresh && answer.free_name && !answer.listed) return go(answer.free_name);
      if (choiceFor !== null && choiceFor !== answer.path) choice = "";
      choiceFor = answer.path;
      target = answer;
      trouble = "";
    } catch (error) {
      if (mine.signal.aborted) return;
      target = null;
      // A bare "not found" is a server that was started before this view existed.
      trouble = error instanceof HttpError && error.status === 404 && !error.payload ? olderServer() : error instanceof Error ? error.message : String(error);
    }
    fresh = false;
    paint();
    onChange();
  }, CHECK_DELAY_MILLISECONDS);

  // `byHand` says the person named the place, so it is no longer the suggestion the view started with.
  function look(byHand = false) {
    if (byHand) fresh = false;
    asked?.abort();
    target = null;
    trouble = !from ? "" : combo.input.value.trim() === "" ? "Say where the copy goes." : "";
    paint();
    onChange();
    if (from && !trouble) ask();
  }

  return {
    element, look, go,
    // `given` names the file being copied from, or is null while there is none. `places` are the shortcuts: each a label, a path, what a
    // click says of a file already there, and whether the name is only a suggestion.
    show(given: CopyTarget | null, places: { label: string; path: string; way: string; suggestion: boolean }[]) {
      from = given;
      shortcuts.replaceChildren(...places.map((place) => h("button", { class: "chip-button", type: "button", text: place.label, title: short(place.path), onclick: () => go(place.path, place.way, place.suggestion) })));
      look();
    },
    read() {
      const found = target;
      const settled = found !== null && !trouble;
      const taken = settled && (found.state === "vault" || found.state === "other");
      // A file that nothing can be added to can only be replaced, so there is nothing to choose.
      const way = !taken ? "throw-error" : found.state === "vault" && found.same_version ? choice : "overwrite";
      const ready = settled && !found.block && (found.state === "free" || (taken && way !== ""));
      const why = trouble || (!from ? "Choose the vault file to copy from." : !settled ? "Looking at where the copy goes." : taken && !found.block && way === "" ? "Say whether the copy is added to the file that is there, or replaces it." : !ready ? "Choose another place for the copy." : "");
      return { path: combo.input.value.trim(), shown: settled ? short(found.path) : "", found: settled ? found : null, looking: Boolean(from) && found === null && !trouble, conflict: way, replaces: taken && way === "overwrite", ready, why };
    },
  };
}
