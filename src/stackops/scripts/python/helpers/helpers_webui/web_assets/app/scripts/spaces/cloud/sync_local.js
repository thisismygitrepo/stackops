import { debounce, h, icon, tildify } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { lookAt, noteRecentPath } from "../../path_picker/api.js";
import { createPathField } from "../../path_picker/field.js";
import { formatBytes, plural, relativeTime } from "../../words.js";

const PURPOSE = "cloud-sync";
const TYPING_PAUSE_MILLISECONDS = 250;
const shown = (path) => tildify(path, state.boot.home);

// The side of the sync that is on this computer: the app's path box for a folder, and under it what sits there. A folder that is not there
// yet is taken too, since a sync from the cloud makes it. `onChange(found)` hears each time the pick settles: what sits at the path
// (`{ path, name, kind, files, size, capped, modified }`, `kind` being "folder" or "missing"), or null while there is nothing to sync with.
export function createLocalSide({ value, onChange }) {
  let ticket = 0;
  const role = h("span", { class: "cloud-sync-role" });
  const card = h("div", { class: "cloud-sync-found", hidden: true });
  const field = createPathField({
    label: "Folder on this computer", kind: "folder", value: shown(value), purpose: PURPOSE, placeholder: "Type a folder, or pick one", places: true, start: "~/", remembers: false,
    onInput: debounce(() => look(), TYPING_PAUSE_MILLISECONDS), onPick: () => look(),
  });
  const element = h(
    "article",
    { class: "cloud-sync-side", "data-place": "local" },
    h("header", { class: "cloud-sync-side-head" }, h("span", { class: "cloud-sync-side-glyph" }, icon("monitor", 18)), h("div", {}, h("span", { class: "overline", text: "This computer" }), h("strong", { text: state.boot.host })), role),
    field.element,
    card,
  );

  function settle(found, tone, text) {
    field.say(tone, text);
    element.classList.toggle("set", found !== null);
    card.hidden = found === null;
    if (found !== null) {
      const most = found.capped ? "more than " : "";
      const facts = found.kind === "missing" ? "Not there yet. A sync that brings files here makes it." : [`${most}${plural(found.files, "file")}`, `${most}${formatBytes(found.size)}`, found.modified && `changed ${relativeTime(found.modified)}`].filter(Boolean).join(" · ");
      card.replaceChildren(
        h("span", { class: `cloud-sync-found-glyph${found.kind === "missing" ? " fresh" : ""}` }, icon(found.kind === "missing" ? "plus" : "folder", 20)),
        h("div", { class: "cloud-sync-found-text" }, h("strong", { text: found.name || found.path }), h("span", { text: facts }), h("span", { class: "dim", title: found.path, text: `\u200e${shown(found.path)}` })),
      );
    }
    onChange(found);
  }

  // Reads what sits at the typed path. The answer that arrives for an earlier text is dropped.
  async function look() {
    const mine = (ticket += 1);
    const typed = field.input.value.trim();
    if (typed === "") return settle(null, "", "");
    field.say("busy", "Looking");
    try {
      const measure = await lookAt(typed);
      if (mine !== ticket) return;
      if (measure.kind === "folder") field.noteFolder(measure.path);
      if (measure.kind === "folder" || measure.kind === "missing") settle(measure, "", "");
      else settle(null, "bad", "A sync takes a folder, and this is not one.");
    } catch (error) {
      if (mine === ticket) settle(null, "bad", error.message);
    }
  }

  if (value) look();
  return {
    element,
    set(path) {
      field.setValue(shown(path));
      return look();
    },
    look,
    setRole([tone, text]) {
      role.className = `cloud-sync-role ${tone}`;
      role.textContent = text;
    },
    // For the view to call once a sync of this folder ran, so the folder is offered again next time.
    remember: (path) => noteRecentPath(PURPOSE, path),
  };
}
