import { h, icon, tildify } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { openDialog } from "../overlays.js";
import { button } from "../widgets.js";
import { createExplorerPane } from "./explorer_pane.js";
import { openLargePreview } from "./preview.js";

export { scoreMark } from "./explorer_pane.js";

const TITLES = { any: "Choose a file or a folder", file: "Choose a file", folder: "Choose a folder" };
const shown = (path) => tildify(path, state.boot.home);

// The explorer as a dialog to pick from (explorer_pane.js is the explorer itself). `kind` is what may be picked, `start` is where it opens
// (a file opens the folder it is in, with the file marked) and `purpose` names whose recent picks are offered. Resolves to the picked path,
// or null.
export function openExplorer({ kind, start, purpose }) {
  const dialog = openDialog({ label: TITLES[kind], size: "explorer" });
  const target = h("span", { class: "pick-target" });
  const choose = button({ label: "Choose", tone: "primary", onclick: () => finish() });
  const pane = createExplorerPane({
    kind, purpose, travel: null, onMark: paintFoot, onPick: () => finish(),
    onExpand: (file) => openLargePreview(file, (path) => pane.open(path)),
    onPreview: (wanted) => dialog.panel.classList.toggle("previewing", wanted),
  });
  const finish = () => pane.choice() !== null && dialog.close(pane.choice());

  function paintFoot() {
    const picked = pane.choice();
    // The mark in front keeps a path that is cut on the left reading left to right, so its first sign stays where it belongs.
    target.textContent = picked === null ? "Pick a file from the list" : `\u200e${shown(picked)}`;
    target.title = picked ?? "";
    choose.disabled = picked === null;
    choose.lastElementChild.textContent = picked !== null && picked === pane.listing()?.path ? "Choose this folder" : "Choose";
  }

  dialog.panel.classList.toggle("previewing", pane.previewing());
  dialog.body.append(
    h("header", { class: "pick-head" }, h("h2", { text: TITLES[kind] }), h("p", { text: `On ${state.boot.host}. Double-click a folder to open it.` })),
    pane.bar,
    pane.main,
    h("footer", { class: "pick-foot" }, icon(kind === "file" ? "report" : "folder", 15), target, button({ label: "Cancel", onclick: () => dialog.close(null) }), choose),
  );
  pane.open(start || ".").then(() => pane.rows.focus({ preventScroll: true }));
  return dialog.closed.then((path) => (typeof path === "string" ? path : null));
}
