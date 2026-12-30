import { createRoot } from "react-dom/client";
import { state } from "../../../scripts/state";
import { openDialog } from "../overlays";
import { ExplorerPane, type ExplorerOptions } from "./explorer_pane";

const TITLES = { any: "Choose a file or a folder", file: "Choose a file", folder: "Choose a folder" };

export async function openExplorer(options: ExplorerOptions) {
  const title = TITLES[options.kind];
  const dialog = openDialog<string>({ label: title, size: "explorer" });
  const root = createRoot(dialog.body);
  root.render(<>
    <header className="pick-head"><h2>{title}</h2><p>On {state.boot.host}. Double-click a folder to open it.</p></header>
    <ExplorerPane {...options} dialog={dialog} />
  </>);
  const picked = await dialog.closed;
  root.unmount();
  return picked ?? null;
}
