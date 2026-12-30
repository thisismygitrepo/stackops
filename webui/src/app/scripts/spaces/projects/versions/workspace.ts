import type * as W from "../../../../../api/contracts";
import { debounce, h, icon } from "../../../../../scripts/dom";
import { createPathField } from "../../../path_picker/field";
import { field } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { countRepositories, shownPath } from "../words";

const TYPING_PAUSE_MILLISECONDS = 450;

// Which folder's versions the page shows. A workspace is a folder that holds repositories, or one repository by itself. It is picked with the
// app's path box, and the folders the registered repositories sit in are offered under it, so the usual ones are one press away.
// `onPick(path, typed)` hears a pick, or a pause in typing with `typed` set.
export function createWorkspaceBar({ onPick }: { onPick: (path: string, typed?: boolean) => void }) {
  const box = createPathField({
    label: "Workspace", kind: "folder", purpose: "projects-versions", placeholder: "The folder that holds the repositories", places: true,
    onInput: debounce((typed: string) => onPick(typed.trim(), true), TYPING_PAUSE_MILLISECONDS),
    onPick: (path: string) => onPick(path, false),
  });
  const facts = h("p", { class: "projects-versions-where" });
  const others = h("div", { class: "projects-versions-others", hidden: true });

  // `typed` says the person is typing in the box, which is then left as they have it.
  function paint(view: W.VersionsView, typed?: boolean) {
    if (!typed) box.setValue(shownPath(view.workspace));
    if (view.exists) box.noteFolder(view.workspace);
    facts.className = `projects-versions-where${view.exists ? "" : " bad"}`;
    facts.replaceChildren(
      ...(view.exists
        ? [
            h("span", {}, icon("branch", 13), view.repositories_now > 0 ? `${countRepositories(view.repositories_now)} here now` : "No repository right inside this folder"),
            h("span", { title: view.file }, icon("report", 13), view.has_file && view.file_modified !== null ? `Its versions file last changed ${relativeTime(view.file_modified)}` : "No version saved here yet"),
          ]
        : [h("span", {}, icon("alert", 13), `There is no folder at ${shownPath(view.workspace)}.`)]),
    );
    others.hidden = view.candidates.length === 0;
    others.replaceChildren(
      h("span", { class: "dim", text: "Other folders with registered repositories" }),
      ...view.candidates.map((candidate) =>
        h(
          "button",
          { class: "chip-button", type: "button", title: candidate.path, onclick: () => onPick(candidate.path, false) },
          icon("folder", 13),
          shownPath(candidate.path),
          h("b", { title: candidate.versions > 0 ? plural(candidate.versions, "saved version") : "No version saved there yet", text: String(candidate.versions) }),
        ),
      ),
    );
  }

  return { element: h("section", { class: "projects-versions-card projects-versions-workspace" }, field("Workspace", box.element, "Versions are kept in a file named versions.json inside this folder."), facts, others), paint, acceptDropsOn: box.acceptDropsOn };
}
