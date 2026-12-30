import { debounce, h, icon, tildify } from "../../../../../scripts/dom";
import { asError, state } from "../../../../../scripts/state";
import { lookAt, noteRecentPath } from "../../../path_picker/api";
import { createPathField } from "../../../path_picker/field";

const TYPING_PAUSE_MILLISECONDS = 250;
const short = (path: string) => tildify(path, state.boot.home);
const lastName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

// The folder a path lies in. A file straight under a root keeps the root's own separator.
function folderOf(path: string) {
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  const folder = path.slice(0, cut);
  return folder === "" || /^[A-Za-z]:$/.test(folder) ? path.slice(0, cut + 1) : folder;
}

// Where an export is written: the shared path box for a file that may not be there yet, and under it what stands at that place now. It starts
// with a name in the home folder, so the export is one press away. `suggest()` gives that name and is asked again by `resuggest`, when
// the kind of file changes: a name nobody touched follows the change. `read()` gives `{ path, replaces }` once the file can be written,
// else null. `onChange` hears every time that answer may have changed.
export function createSaveTarget({ label, purpose, suggest, value, onChange }: { label: string; purpose: string; suggest(): string; value?: string; onChange(): void }) {
  let found: { path: string; state: "new" | "nofolder"; folder: string } | { path: string; state: "file" | "folder" | "other" } | null = null;
  let trouble = "";
  let ticket = 0;
  let suggested = suggest();
  const field = createPathField({
    label, kind: "file", fresh: true, purpose, start: "~/", value: value || suggested, placeholder: `A file name, such as ${suggested}`, emptyText: "Nothing to suggest",
    onInput: debounce(() => look(), TYPING_PAUSE_MILLISECONDS),
    onPick: () => look(),
  });
  const standing = h("p", { class: "stackops-explore-standing", role: "status" });
  const element = h("div", { class: "stackops-explore-target" }, field.element, standing);

  function paint() {
    const say = (tone: string, text: string, extra?: HTMLElement) => {
      standing.className = `stackops-explore-standing ${tone}`;
      standing.replaceChildren(...[tone === "busy" ? h("i", { class: "ring" }) : icon(tone === "good" ? "check" : tone === "" ? "info" : "alert", 14), h("span", { text }), extra].filter((node) => node !== undefined));
    };
    if (trouble) return say("bad", trouble);
    if (field.input.value.trim() === "") return say("", "Type where the file goes, or pick a folder and add a name.");
    if (!found) return say("busy", "Looking at that place");
    if (found.state === "new") return say("good", `A new file, ${short(found.path)}.`);
    if (found.state === "file") return say("warn", `${short(found.path)} is there already. Writing replaces it.`);
    if (found.state === "nofolder") return say("bad", `The folder ${short(found.folder)} is not there. Pick one that is.`);
    if (found.state === "other") return say("bad", "That is neither a file nor a folder.");
    const inside = `${found.path}${/[\\/]$/.test(found.path) ? "" : found.path.includes("\\") ? "\\" : "/"}${lastName(suggested)}`;
    say("warn", `${short(found.path)} is a folder. The file needs a name inside it.`, h("button", { class: "link", type: "button", text: `Use ${short(inside)}`, onclick: () => set(short(inside)) }));
  }

  // Reads what stands at the typed path. An answer that arrives for an earlier text is dropped.
  async function look() {
    const mine = (ticket += 1);
    const typed = field.input.value.trim();
    found = null;
    trouble = "";
    paint();
    onChange();
    if (typed === "") return;
    try {
      const at = await lookAt(typed);
      if (mine !== ticket) return;
      if (at.kind === "missing") {
        const parent = await lookAt(folderOf(at.path));
        if (mine !== ticket) return;
        found = { path: at.path, state: parent.kind === "folder" ? "new" : "nofolder", folder: parent.path };
      } else found = { path: at.path, state: at.kind === "file" || at.kind === "folder" ? at.kind : "other" };
    } catch (cause) {
      const error = asError(cause);
      if (mine !== ticket) return;
      trouble = error.message;
    }
    paint();
    onChange();
  }

  function set(path: string) {
    field.setValue(path);
    return look();
  }

  // The first look waits a turn: whoever made this hears of it through `onChange`, and is not done making itself yet.
  paint();
  queueMicrotask(look);
  return {
    element, set, look,
    read: () => (found && (found.state === "new" || found.state === "file") ? { path: found.path, replaces: found.state === "file" } : null),
    // What is typed is also true while the answer is on its way, so a button can say why it waits.
    pending: () => field.input.value.trim() !== "" && !found && !trouble,
    resuggest() {
      const before = suggested;
      suggested = suggest();
      if (field.input.value.trim() === before) set(suggested);
    },
    // Called once the file was written, so the place is offered again next time and the line under the box says the file is there.
    written(path: string) {
      noteRecentPath(purpose, path);
      return look();
    },
  };
}
