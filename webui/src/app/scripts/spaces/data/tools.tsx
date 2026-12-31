import { state } from "../../../../scripts/state";
import type { AppContext } from "../../context";
import { linkCard, toolCard } from "../../space_kit";
import { blurbOf, titleOf } from "../../words";

// The cards under the list, two rows of four. A card says what the rest of the app says of its tool (catalog.ts), so a tool reads the same
// here, in search and on the other pages that lead to it. Encrypt is the one card that stands for two tools, and is named for both.
const FILE_TOOLS: [string, string?][] = [["cloud transfer"], ["devops data encrypt", "Encrypt or decrypt"], ["devops data subset"]];
const CLOUD_TOOLS = ["cloud sync", "cloud copy", "cloud mount"];

export function Tools({ context: { tools } }: { context: AppContext }) {
  const card = (path: string, label?: string) => {
    const node = state.nodes.get(path);
    return node && toolCard(tools, node, label);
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
          {FILE_TOOLS.map(([path, label]) => card(path, label))}
        </div>
      </section>
      <section className="block">
        <div className="section-head">
          <h2>Cloud storage</h2>
        </div>
        <div className="tool-grid data-tools">
          {CLOUD_TOOLS.map(path => card(path))}
          {onedrive &&
            linkCard({
              href: "#/tools/cloud/onedrive",
              emoji: onedrive.icon || "🗂️",
              name: onedrive.path,
              title: titleOf(onedrive),
              blurb: blurbOf(onedrive),
            })}
        </div>
      </section>
    </>
  );
}
