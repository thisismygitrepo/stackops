import { state } from "../../../../scripts/state";
import { ExplorerPane } from "../../path_picker/explorer_pane";
import { backLink } from "../../space_kit";

export default function Explorer({ path }: { path: string }) {
  return (
    <div className="space-part data-explorer">
      {backLink("#/data", "Data")}
      <header className="view-head">
        <div className="view-title">
          <h1>Explorer</h1>
          <p>The folders and files on {state.boot.host}.</p>
        </div>
      </header>
      <ExplorerPane kind="any" start={path} purpose="explorer" />
    </div>
  );
}
