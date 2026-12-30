import type * as Wire from "../../../../../api/contracts";
import { h, icon, tildify } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { emojiTile, sectionHead } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { contentMarks, installerFacts, nextStep, sizeWords } from "./facts";
import { describeTarget } from "./words";

// The installers already in the folder the job on show writes to: archives that were built and folders that were downloaded, newest first.
// A row opens to the same facts a finished run shows, so an installer made last week reads like one made a minute ago.
export function createShelf() {
  const open = new Set<string>();
  const count = h("span", { class: "count" });
  const where = h("span", { class: "stackops-offline-shelf-where" });
  const list = h("div", { class: "stackops-offline-shelf-list" });
  const element = h("section", { class: "stackops-offline-shelf" }, sectionHead("Already in that folder", count), where, list);

  function row(installer: Wire.InstallerView) {
    const made = describeTarget(installer.target);
    const facts = h("div", { class: "stackops-offline-shelf-facts", hidden: !open.has(installer.path) });
    const fill = () => facts.replaceChildren(installerFacts(installer), h("p", { class: "stackops-offline-next" }, icon("arrow", 14), h("span", { text: nextStep(installer) })));
    if (open.has(installer.path)) fill();
    const head = h(
      "button",
      {
        class: "stackops-offline-shelf-row", type: "button", "aria-expanded": String(open.has(installer.path)),
        onclick() {
          const shown = !open.has(installer.path);
          if (shown) open.add(installer.path);
          else open.delete(installer.path);
          if (shown) fill();
          facts.hidden = !shown;
          head.setAttribute("aria-expanded", String(shown));
        },
      },
      emojiTile(made.emoji, installer.target, 38),
      h("span", { class: "stackops-offline-shelf-text" }, h("strong", { text: `${made.label} · ${installer.kind === "archive" ? "archive" : "unpacked folder"}` }), h("span", { text: `${sizeWords(installer)} · written ${relativeTime(installer.written_at)}` })),
      h("span", { class: "stackops-offline-shelf-marks" }, contentMarks(installer)),
      icon("down", 15),
    );
    return h("div", { class: "stackops-offline-shelf-item" }, head, facts);
  }

  return {
    element,
    // `found` is what the server read in the folder, or nothing while no folder is settled on.
    paint(found: Wire.InstallersView | null) {
      element.hidden = !found || found.kind === "other";
      if (!found || element.hidden) return;
      const installers = found.installers;
      count.textContent = installers.length ? plural(installers.length, "installer") : "";
      where.textContent = tildify(found.folder, state.boot.home);
      list.replaceChildren(...(installers.length ? installers.map(row) : [h("p", { class: "stackops-offline-shelf-empty", text: found.kind === "missing" ? "The folder does not exist yet. The first download or build makes it." : "No installer here yet. A download or a build puts one in." })]));
    },
  };
}
