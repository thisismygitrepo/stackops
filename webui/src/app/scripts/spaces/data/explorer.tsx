import { Icon } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { ExplorerPane } from "../../path_picker/explorer_pane";

export default function Explorer({ path }: { path: string }) {
  return (
    <div className="space-part data-explorer">
      <a className="part-back" href="#/data">
        <Icon name="back" size={15} />
        <span>Data</span>
      </a>
      <header className="view-head">
        <div className="view-title">
          <h1>Explorer</h1>
          <p>The folders and files on {state.boot.host}. Click one to see what is in it. Double-click to open it.</p>
        </div>
      </header>
      <ExplorerPane kind="any" start={path} purpose="explorer" />
    </div>
  );
}
