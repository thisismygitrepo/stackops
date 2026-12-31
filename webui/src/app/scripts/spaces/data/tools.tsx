import { Icon } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import type { AppContext } from "../../context";
import { linkCard } from "../../space_kit";
import { emojiTile } from "../../widgets";
import { titleOf } from "../../words";

// The cards under the list, two rows of four. Each says what it is for in a line that fits the card, so nothing is cut off; the tools' own
// longer descriptions stay with their sheets and with search.
const FILE_TOOLS: [string, string, string?][] = [
  ["cloud transfer", "Copy a file or folder to or from another machine of yours."],
  ["devops data encrypt", "Lock a file or folder with a password or key, or open one.", "Encrypt or decrypt"],
  ["devops data subset", "Write some of your backups to a list file of their own."],
];
const CLOUD_TOOLS: [string, string, string?][] = [
  ["cloud sync", "Compare a folder here with one in your cloud, then sync."],
  ["cloud copy", "Send a file or folder to a cloud account, or bring one back."],
  ["cloud mount", "Show a cloud account as a folder on this machine."],
];

export function Tools({ context: { tools } }: { context: AppContext }) {
  const card = ([path, blurb, title]: [string, string, string?]) => {
    const node = state.nodes.get(path);
    return (
      node && (
        <button key={path} className="tool-card lit" type="button" onClick={() => tools.open(path)}>
          {emojiTile(node.icon || "✨", path, 40)}
          <span className="tool-card-text">
            <strong>{title ?? titleOf(node)}</strong>
            <span>{blurb}</span>
          </span>
          <Icon name="arrow" size={14} />
        </button>
      )
    );
  };
  const onedrive = state.nodes.get("cloud onedrive");
  return (
    <>
      <section className="block">
        <div className="section-head">
          <h2>Files</h2>
        </div>
        <div className="tool-grid data-tools">
          {linkCard({
            href: "#/data/explorer",
            emoji: "🗂️",
            name: "explorer",
            title: "Explorer",
            blurb: "Walk through this machine's folders and look inside files.",
          })}
          {FILE_TOOLS.map(card)}
        </div>
      </section>
      <section className="block">
        <div className="section-head">
          <h2>Cloud storage</h2>
        </div>
        <div className="tool-grid data-tools">
          {CLOUD_TOOLS.map(card)}
          {onedrive &&
            linkCard({
              href: "#/tools/cloud/onedrive",
              emoji: onedrive.icon || "🗂️",
              name: onedrive.path,
              title: titleOf(onedrive),
              blurb: "Browse, upload and download with your Microsoft account.",
            })}
        </div>
      </section>
    </>
  );
}
