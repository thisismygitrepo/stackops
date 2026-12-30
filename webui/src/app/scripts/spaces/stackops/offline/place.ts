import { type DomChild, debounce, h, icon, tildify } from "../../../../../scripts/dom";
import type * as Wire from "../../../../../api/contracts";
import { asError, state } from "../../../../../scripts/state";
import { createPathField } from "../../../path_picker/field";
import { relativeTime } from "../../../words";
import { sizePhrase } from "./facts";
import { joinPath, readInstallers } from "./words";

type Place = { ok: false; found: Wire.InstallersView | null } | {
  ok: true;
  found: Wire.InstallersView;
  folder: string;
  target: string;
  existing: Wire.InstallerView | null;
  beside: Wire.InstallerView | null;
};

const TYPING_PAUSE_MILLISECONDS = 300;
const shown = (path: string) => tildify(path, state.boot.home);

// Where a download or a build is written. The box takes a folder to put the installer in, and is empty for the default one. The installer
// keeps its own name inside that folder, which matters for a download: the command empties the folder it is given, so it is never handed
// the folder the person picked, only the one named after the installer inside it. The line under the box says where that is, and what is
// there now and would be replaced. `nameOf()` is that name; `onSettle(place)` hears each time the folder was read.
export function createPlace({ label, purpose, defaultFolder, nameOf, alsoRemoved, onSettle }: {
  label: string; purpose: string; defaultFolder: string; nameOf(): string; alsoRemoved?(): string; onSettle(place: Place): void;
}) {
  let found: Wire.InstallersView | null = null;
  let trouble = "";
  let ticket = 0;
  const line = h("p", { class: "stackops-offline-place-line" });
  const field = createPathField({
    label, kind: "folder", purpose, places: true, placeholder: `Default: ${shown(defaultFolder)}`, emptyText: "Nothing here by that name. A new folder is made.",
    onInput: debounce(() => settle(), TYPING_PAUSE_MILLISECONDS), onPick: () => { void settle(); },
  });
  const element = h("div", { class: "stackops-offline-place" }, h("div", { class: "field-label" }, h("span", { text: label })), field.element, line);

  // What the last reading says: the folder, the installer's own path inside it, the installer that is there now under that name, and the
  // second thing the run would remove (a build deletes the unpacked folder left beside an earlier archive).
  function read(): Place {
    if (found === null || found.kind === "other") return { ok: false, found };
    const { installers } = found;
    const pick = (name: string) => (name ? (installers.find((installer) => installer.name === name) ?? null) : null);
    return { ok: true, found, folder: found.folder, target: joinPath(found.folder, nameOf()), existing: pick(nameOf()), beside: alsoRemoved ? pick(alsoRemoved()) : null };
  }

  function paint() {
    const place = read();
    const say = (tone: string, ...content: DomChild[]) => {
      line.className = `stackops-offline-place-line ${tone}`;
      line.replaceChildren(icon(tone === "" ? "arrow" : "alert", 14), h("span", {}, ...content));
    };
    if (trouble) say("bad", trouble);
    else if (found === null) say("", "Reading the folder");
    else if (!place.ok) say("bad", `${shown(found.folder)} is not a folder. Pick a folder to put the installer in.`);
    else {
      const replaced = [place.existing, place.beside].filter((item) => item !== null);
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
    } catch (cause) {
      const error = asError(cause);
      if (mine !== ticket) return read();
      found = null;
      trouble = error.message;
    }
    paint();
    const result = read();
    onSettle(result);
    return result;
  }

  return {
    element, settle, read, paint,
    set(path: string) {
      field.setValue(path);
      return settle();
    },
  };
}
