import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { button, pill } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { home, remoteName } from "../update/words";
import { checkoutLine } from "./words";

const joined = (folder: string, name: string) => `${folder.replace(/[\\/]$/, "")}${folder.includes("\\") ? "\\" : "/"}${name}`;

// Why the source cannot go into this folder, or "" when it can. These are the cases the command refuses or would fail on at its first step.
export function folderTrouble(folder: Wire.FolderView) {
  if (folder.kind === "file") return "That is a file. The source needs a folder.";
  if (folder.kind === "occupied")
    return `This folder holds ${plural(folder.entries, "thing")}${folder.entries_capped ? " or more" : ""} and is not a git repository. The source needs a folder that is empty or not there yet.`;
  if (folder.kind === "checkout" && folder.checkout?.problem !== "")
    return "This folder has a git record that git cannot read, so it can neither be downloaded into nor brought up to date.";
  if (folder.kind === "checkout" && !folder.stackops)
    return `This folder is a git repository of something else${folder.checkout!.origin ? `, ${remoteName(folder.checkout!.origin)}` : ""}. Pick another folder for the StackOps source.`;
  if ((folder.kind === "missing" || folder.kind === "empty") && !folder.writable) return `You are not allowed to write in ${home(folder.above)}.`;
  return "";
}

// What sits at the folder named for the source, as the server read it, and what that means for the download. `onUse(path)` puts another
// path in the box: a new folder inside an occupied one, or the folder the update follows.
export function folderCard({ folder, usual, onUse }: { folder: Wire.FolderView; usual: Wire.FolderView; onUse(path: string): void }) {
  const bad = folderTrouble(folder);
  const checkout = folder.kind === "checkout" && folder.checkout?.problem === "" ? folder.checkout : null;
  const title = bad
    ? "This folder cannot take the source"
    : folder.kind === "missing"
      ? "A new folder"
      : folder.kind === "empty"
        ? "An empty folder"
        : "This folder already holds the StackOps source";
  const words =
    bad ||
    (folder.kind === "missing"
      ? `The folder is made${folder.above === folder.path.replace(/[\\/][^\\/]+$/, "") ? "" : ", with the missing folders above it,"} and the source goes into it.`
      : folder.kind === "empty"
        ? "The source goes straight into it."
        : "Nothing is downloaded again. You can move it to another branch or tag, bring it up to date, or install StackOps from it.");
  const head = checkout?.head;
  return (
    <div className={`machine-install-folder ${bad ? "bad" : ""}`}>
      <span className="machine-install-folder-glyph">{icon(bad ? "alert" : checkout ? "branch" : "folder", 20)}</span>
      <div className="machine-install-folder-text">
        <strong>
          <span>{title}</span>
          {folder.usual && pill("Update StackOps follows this folder", "accent")}
          {folder.shallow && pill("Shallow copy", "")}
        </strong>
        <p>{words}</p>
        {checkout && (
          <p>{`${checkoutLine(checkout)}.${checkout.origin ? ` It follows ${remoteName(checkout.origin)}.` : " It has no remote called origin."}`}</p>
        )}
        {head && <p className="dim">{`Last commit "${head.title}", ${relativeTime(head.committed_at)}.`}</p>}
        <div className="machine-install-folder-ways">
          {folder.kind === "occupied" &&
            button({ label: "A new folder inside it", glyph: "plus", small: true, onclick: () => onUse(joined(folder.path, "stackops")) })}
          {!folder.usual &&
            button({
              label: `Use ${home(usual.path)}`,
              glyph: "folder",
              small: true,
              tone: "ghost",
              title: "The one folder Update StackOps looks in for the source",
              onclick: () => onUse(usual.path),
            })}
        </div>
      </div>
    </div>
  );
}
