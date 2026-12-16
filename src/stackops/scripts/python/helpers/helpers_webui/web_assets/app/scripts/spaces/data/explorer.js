import { h } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { createExplorerPane } from "../../path_picker/explorer_pane.js";
import { openLargePreview } from "../../path_picker/preview.js";
import { backLink, viewHead } from "../../space_kit.js";

const EXPLORER_HASH = "#/data/explorer";
const hashOf = (path) => `${EXPLORER_HASH}/${encodeURIComponent(path)}`;

// Data › Explorer, at #/data/explorer: the path picker's explorer as a page of its own, to walk through the folders of this machine and
// look inside files without picking anything. The address names the open folder, or the marked file, as its last part
// (#/data/explorer/<path>), so a reload and the browser's Back land where the person was, and a link can lead to a folder.
export function createPart() {
  // The path the address stands for, once the explorer has shown it.
  let at = null;
  const here = () => location.hash === EXPLORER_HASH || location.hash.startsWith(`${EXPLORER_HASH}/`);
  const large = (file) => openLargePreview(file, (path) => travel(path));
  // Going to the folder that is already open reads it again.
  const travel = (path) => (hashOf(path) === location.hash ? pane.open(path) : (location.hash = hashOf(path)));
  const pane = createExplorerPane({
    kind: "any", purpose: "explorer", travel,
    onMark() {
      const listing = pane.listing();
      if (!listing || !here()) return;
      // A marked folder is not named: its path would stand for the folder opened, not for the one it is in.
      const marked = pane.target();
      at = marked?.kind === "file" ? marked.path : listing.path;
      if (location.hash !== hashOf(at)) history.replaceState(null, "", hashOf(at));
    },
    onPick: () => pane.target()?.kind === "file" && large(pane.target()),
    onExpand: large,
    onPreview: null,
  });
  const element = h(
    "div",
    { class: "data-explorer" },
    backLink("#/data", "Data"),
    viewHead({ title: "Explorer", lede: `The folders and files on ${state.boot.host}. Click one to see what is in it. Double-click a folder to open it, and a file to read it large.` }),
    pane.bar,
    pane.main,
  );

  // Arriving without a path keeps what is open, and starts in the working folder the first time.
  function show(rest) {
    const asked = rest[0] ?? "";
    if (asked === "" && at !== null) return void history.replaceState(null, "", hashOf(at));
    if (asked !== at) pane.open(asked || ".").then(() => pane.rows.focus({ preventScroll: true }));
  }

  return { element, show };
}
