import { debounce, h, icon, tildify } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { createPathField } from "../../../path_picker/field.js";
import { relativeTime } from "../../../words.js";
import { sizePhrase } from "./facts.js";
import { joinPath, readInstallers } from "./words.js";

const TYPING_PAUSE_MILLISECONDS = 300;
const shown = (path) => tildify(path, state.boot.home);

// Where a download or a build is written. The box takes a folder to put the installer in, and is empty for the default one. The installer
// keeps its own name inside that folder, which matters for a download: the command empties the folder it is given, so it is never handed
// the folder the person picked, only the one named after the installer inside it. The line under the box says where that is, and what is
// there now and would be replaced. `nameOf()` is that name; `onSettle(place)` hears each time the folder was read.
export function createPlace({ label, purpose, defaultFolder, nameOf, alsoRemoved = () => "", onSettle }) {
  let found = null;
  let trouble = "";
  let ticket = 0;
  const line = h("p", { class: "stackops-offline-place-line" });
  const field = createPathField({
    label, kind: "folder", purpose, places: true, placeholder: `Default: ${shown(defaultFolder)}`, emptyText: "Nothing here by that name. A new folder is made.",
    onInput: debounce(() => settle(), TYPING_PAUSE_MILLISECONDS), onPick: () => settle(),
  });
  const element = h("div", { class: "stackops-offline-place" }, h("div", { class: "field-label" }, h("span", { text: label })), field.element, line);

  // What the last reading says: the folder, the installer's own path inside it, the installer that is there now under that name, and the
  // second thing the run would remove (a build deletes the unpacked folder left beside an earlier archive).
  function read() {
    if (found === null || found.kind === "other") return { ok: false, found };
    const pick = (name) => (name ? (found.installers.find((installer) => installer.name === name) ?? null) : null);
    return { ok: true, found, folder: found.folder, target: joinPath(found.folder, nameOf()), existing: pick(nameOf()), beside: pick(alsoRemoved()) };
  }

  function paint() {
    const place = read();
    const say = (tone, ...content) => {
      line.className = `stackops-offline-place-line ${tone}`;
      line.replaceChildren(icon(tone === "" ? "arrow" : "alert", 14), h("span", {}, ...content));
    };
    if (trouble) say("bad", trouble);
    else if (found === null) say("", "Reading the folder");
    else if (!place.ok) say("bad", `${shown(found.folder)} is not a folder. Pick a folder to put the installer in.`);
    else {
      const replaced = [place.existing, place.beside].filter(Boolean);
      say(
        replaced.length ? "warn" : "",
        "It is written to ", h("code", { text: shown(place.target) }), ".",
        found.kind === "missing" && " That folder does not exist yet and is made first.",
        ...replaced.map((installer) => ` ${installer.kind === "archive" ? "An archive" : "A folder"} of that name is there, ${sizePhrase(installer)}, written ${relativeTime(installer.written_at)}. It is ${installer.kind === "archive" ? "written over" : "deleted first"}.`),
      );
    }
  }

  // Reads the folder that is typed, or the default one for an empty box. An answer for an earlier text is dropped.
  async function settle() {
    const mine = (ticket += 1);
    try {
      const fresh = await readInstallers(field.input.value.trim() || defaultFolder);
      if (mine !== ticket) return read();
      found = fresh;
      trouble = "";
    } catch (error) {
      if (mine !== ticket) return read();
      found = null;
      trouble = error.message;
    }
    paint();
    onSettle(read());
    return read();
  }

  return {
    element, settle, read, paint,
    set(path) {
      field.setValue(path);
      return settle();
    },
  };
}
