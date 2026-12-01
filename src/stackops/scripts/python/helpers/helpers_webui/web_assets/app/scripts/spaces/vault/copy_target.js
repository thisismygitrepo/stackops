import { debounce, h, icon, tildify } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { createPathField } from "../../path_picker/field.js";
import { formatBytes, plural, relativeTime } from "../../words.js";
import { readTarget } from "./copy_api.js";
import { capital, fileWords } from "./copy_words.js";
import { mark } from "./tools_kit.js";

const CHECK_DELAY_MILLISECONDS = 300;
const NEW_FILE = "~/vault-copy.json";
// What can be done with a vault file that is already at the place, each with what becomes of what it holds.
const WAYS = [
  ["append", "plus", "Add to it", "Keeps what it holds. The chosen logins go in after."],
  ["overwrite", "refresh", "Replace it", "Removes what it holds. Only the chosen logins remain."],
];
const BLOCKS = {
  folder: (blocker) => `You are not allowed to write in ${blocker}. Choose another place.`,
  file: (blocker) => `You are not allowed to change ${blocker}. Choose another place.`,
  "not-folder": (blocker) => `${blocker} is a file, not a folder, so nothing can be put inside it. Choose another place.`,
};
const short = (path) => tildify(path, state.boot.home);

// Where the copy goes: a path to type or pick, the places most copies go to as shortcuts, and under it what stands at that place now and
// what the copy does there. `read()` gives the path, what the server found there, how a file already there is treated, and whether the copy
// can be made. With no `path` handed over the copy starts as a new file in the home folder, under a name nothing has yet.
export function createTargetField({ path, conflict, onChange }) {
  let from = null;
  let found = null;
  let trouble = "";
  let choice = conflict;
  // The file the choice was made for. A choice does not follow the person to another file: replacing is only ever said of the file in view.
  let choiceFor = null;
  let fresh = path === "";
  let asked = null;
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
  function go(place, way = "", suggestion = false) {
    combo.setValue(short(place));
    // A long path is shown from its end, where the file's name is.
    combo.input.scrollLeft = combo.input.scrollWidth;
    choice = way;
    choiceFor = null;
    fresh = suggestion;
    look(!suggestion);
  }
  const offer = (label, place) => h("button", { class: "vault-copy-offer", type: "button", onclick: () => go(place) }, icon("arrow", 13), h("span", { text: label }));

  function choose(way) {
    const held = standing.contains(document.activeElement);
    choice = way;
    choiceFor = found?.path ?? null;
    paint();
    if (held) standing.querySelector(`[data-way="${way}"]`)?.focus();
    onChange();
  }

  function paint() {
    const line = (tone, text, ...extra) => standing.replaceChildren(mark(tone), h("div", {}, h("p", { text }), ...extra.filter(Boolean)));
    if (!from) return line("idle", "What happens at this place is shown once there is a file to copy from.");
    if (trouble) return line("bad", trouble);
    if (!found) return line("busy", "Looking at that place");
    const shown = short(found.path);
    const beside = found.free_name && offer(`Write a new file beside it instead, ${found.free_name.split(/[\\/]/).at(-1)}`, found.free_name);
    if (found.state === "same") return line("bad", "That is the file the logins are taken from. Choose another place.");
    if (found.state === "folder") return line("note", `${shown} is a folder. The copy needs a file name inside it.`, offer(`Use ${short(found.inside)}`, found.inside));
    if (found.block) return line("bad", BLOCKS[found.block](short(found.blocker)), found.block === "file" && beside);
    if (found.state === "free") return line("good", `${found.listed ? `${capital(fileWords(found.listed))} is not there yet. The copy starts it` : `A new file is written at ${shown}`}.${found.makes ? ` The folder ${short(found.makes)} is made for it.` : ""} Only you can read it.`);
    if (found.state === "other") return line("warn", `A file that is not a vault file is already at ${shown} (${formatBytes(found.size)}, changed ${relativeTime(found.modified)}). The copy replaces it.`, beside);
    const there = found.listed ? `${capital(fileWords(found.listed))} holds ${plural(found.holds.length, "login")}` : `A vault file with ${plural(found.holds.length, "login")} is already at ${shown}`;
    if (!found.same_version) return line("warn", `${there}. It was written for another version of the vault, so nothing can be added to it. The copy replaces it.`, beside);
    const ways = h(
      "div",
      { class: "vault-copy-ways", role: "group", "aria-label": "What the copy does to the file that is there" },
      WAYS.map(([id, glyph, title, effect]) => h("button", { class: "vault-copy-way", type: "button", "data-way": id, "aria-pressed": String(choice === id), onclick: () => choose(id) }, icon(glyph, 16), h("span", {}, h("strong", { text: title }), h("span", { text: effect })))),
    );
    line(choice === "overwrite" ? "warn" : choice === "append" ? "good" : "note", `${there}.${choice ? "" : " Say what the copy does to it."}`, ways, !found.listed && beside);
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
      found = answer;
      trouble = "";
    } catch (error) {
      if (mine.signal.aborted) return;
      found = null;
      // A bare "not found" is a server that was started before this view existed.
      trouble = error.status === 404 && !error.payload ? "Restart the web UI before copying. This view is newer than the server that is running." : error.message;
    }
    fresh = false;
    paint();
    onChange();
  }, CHECK_DELAY_MILLISECONDS);

  // `byHand` says the person named the place, so it is no longer the suggestion the view started with.
  function look(byHand = false) {
    if (byHand) fresh = false;
    asked?.abort();
    found = null;
    trouble = !from ? "" : combo.input.value.trim() === "" ? "Say where the copy goes." : "";
    paint();
    onChange();
    if (from && !trouble) ask();
  }

  return {
    element, look, go,
    // `given` names the file being copied from, or is null while there is none. `places` are the shortcuts: each a label, a path, what a
    // click says of a file already there, and whether the name is only a suggestion.
    show(given, places) {
      from = given;
      shortcuts.replaceChildren(...places.map((place) => h("button", { class: "chip-button", type: "button", text: place.label, title: short(place.path), onclick: () => go(place.path, place.way, place.suggestion) })));
      look();
    },
    read() {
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
