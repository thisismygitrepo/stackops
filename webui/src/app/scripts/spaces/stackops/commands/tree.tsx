import type { BrowseItem, BrowseOptions } from "./model";
import { icon } from "../../../../../scripts/dom";
import { emojiTile, highlight, pill } from "../../../widgets";
import { plural } from "../../../words";
import { nodeAddress } from "./words";

// What the search found a row by, when that is not on the row already: an option's own words, or the file its code is in.
function whyOf({ row, match }: BrowseItem, term: string) {
  if (match.place === "options" && match.option) {
    const name = match.option.flags[0] ?? match.option.name;
    return (
      <em>
        <code>{highlight(name, term)}</code>
        <span>{highlight(match.option.help || "An option of this command", term)}</span>
      </em>
    );
  }
  if (match.place === "file")
    return (
      <em>
        <span>{"Its code is in "}</span>
        <code>{highlight(row.file, term)}</code>
      </em>
    );
  // The row shows one line of the description. A word found further down in it is nowhere on the row, so the row says where it was.
  if (match.place === "story" && term && !`${row.blurb} ${row.title}`.toLowerCase().includes(term))
    return (
      <em>
        <span>Found in its full description</span>
      </em>
    );
  return null;
}

// One collection or command. In the tree it sits under its collection, indented, and a collection has the arrow that opens it. In a list it
// stands alone, so it is named by its whole path.
function rowOf(item: BrowseItem, { tree, narrowed, term, picked, isOpen, onToggle, arrangement }: BrowseOptions) {
  const { row, held } = item;
  const open = !row.isCommand && (narrowed || isOpen(row));
  const fold =
    tree && !row.isCommand && !narrowed ? (
      <button
        className="stackops-commands-fold"
        type="button"
        aria-expanded={open}
        aria-label={`${open ? "Close" : "Open"} ${row.title}`}
        onClick={() => onToggle(row)}
      >
        {icon("chevron", 14)}
      </button>
    ) : (
      <span className="stackops-commands-fold" />
    );
  const marks = [
    row.absent && pill("Not on this install", "warn"),
    row.isCommand && row.page && pill(row.page, "accent"),
    row.isCommand && arrangement === "options" && pill(plural(row.options.length, "option")),
    !row.isCommand && <b title={`${plural(row.commands, "command")} inside`}>{row.commands.toLocaleString()}</b>,
  ];
  return (
    <li
      key={row.path}
      className={`stackops-commands-row${row.path === picked ? " picked" : ""}${held ? " held" : ""}${row.isCommand ? "" : " collection"}${open ? " open" : ""}`}
      style={{ "--depth": tree ? row.depth - 1 : 0 } as React.CSSProperties}
    >
      {fold}
      <a className="stackops-commands-link" href={nodeAddress(row.path)} aria-current={row.path === picked ? "true" : undefined}>
        {emojiTile(row.node.icon || (row.isCommand ? "▫️" : "🗂️"), row.top.path, 30)}
        <span className="stackops-commands-text">
          <span className="stackops-commands-name">
            <strong>{highlight(row.title, term)}</strong>
            <code>{highlight(tree ? row.node.name : row.path, term)}</code>
          </span>
          <span className="stackops-commands-blurb">{highlight(row.blurb, term)}</span>
          {whyOf(item, term)}
        </span>
        <span className="stackops-commands-marks">{marks}</span>
      </a>
    </li>
  );
}

// The rows as a list element. `term` is the first typed word, which is the one marked in the text.
export function renderRows(items: BrowseItem[], options: BrowseOptions) {
  return <ul className={`stackops-commands-rows${options.tree ? " tree" : ""}`}>{items.map(item => rowOf(item, options))}</ul>;
}
