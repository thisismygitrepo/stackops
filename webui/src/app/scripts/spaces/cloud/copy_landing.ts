import type * as Wire from "../../../../api/contracts";
import { debounce } from "../../../../scripts/dom";
import { lookAt } from "../../path_picker/api";
import { createPathField } from "../../path_picker/field";
import { field, textBox } from "../../widgets";
import { joinLocal } from "./copy_words";

const TYPING_PAUSE_MILLISECONDS = 250;
export const badName = (name: string) => name === "" || /[\\/]/.test(name);

// Where a download lands on this computer: a folder, picked with the app's path box, and the name the thing gets in it. What the folder is
// and what sits at the landing place now are read through the server each time either changes. `read()` gives the typed folder, the name,
// `land` (what the folder is: a folder, a file, missing, or `failed` with a message) and `there` (what is at the landing place), the last
// two null while they are not looked at. `onChange` hears each change of that.
export function createLanding({ folder, onChange }: { folder: string; onChange: () => void }) {
  let land: Wire.PathMeasure | { kind: "failed"; path: string; message: string } | null = null;
  let there: Wire.PathMeasure | null = null;
  let named = false;
  let ticket = 0;
  const lookSoon = debounce(() => look(), TYPING_PAUSE_MILLISECONDS);
  const folderBox = createPathField({ label: "Folder it lands in", kind: "folder", value: folder, purpose: "cloud-copy-download", places: true, start: "~/", onInput: lookSoon, onPick: () => look() });
  const nameBox = textBox("", { placeholder: "The name it gets here", "aria-label": "Name it gets on this computer", oninput: () => ((named = nameBox.value !== ""), lookSoon(), onChange()) });

  // The folder first, then what sits where the download would land. An answer for an earlier text is dropped.
  async function look() {
    const mine = (ticket += 1);
    const [typed, name] = [folderBox.input.value.trim(), nameBox.value.trim()];
    [land, there] = [null, null];
    onChange();
    if (typed === "") return;
    try {
      const found = await lookAt(typed);
      const spot = badName(name) || found.kind === "file" || found.kind === "other" ? null : await lookAt(joinLocal(found.path, name));
      if (mine !== ticket) return;
      [land, there] = [found, spot];
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (mine !== ticket) return;
      land = { kind: "failed", path: typed, message: error.message };
    }
    onChange();
  }

  return {
    fields: [field("Folder it lands in", folderBox.element), field("Name it gets here", nameBox)],
    look,
    read: () => ({ typed: folderBox.input.value.trim(), name: nameBox.value.trim(), land, there }),
    // The name the thing has by itself goes in the box, unless a name was typed there. `fixed` is a name a caller set, which is kept as if typed.
    suggest(name: string, fixed: boolean = false) {
      if (fixed || !named) nameBox.value = name;
      named = named || fixed;
      look();
    },
    // A new pick starts from its own name again.
    forget: () => (named = false),
  };
}
