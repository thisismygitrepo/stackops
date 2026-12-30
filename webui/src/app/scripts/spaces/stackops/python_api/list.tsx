import type { BrowseItem, BrowseEntry, BrowseOptions } from "./model";
import { icon } from "../../../../../scripts/dom";
import { highlight, pill } from "../../../widgets";
import { countEntries, entryAddress, kindOf } from "./words";

// The mark of what an entry is: a letter on its kind's colour.
export function kindMark(entry: BrowseEntry, size: number = 26) {
  const kind = kindOf(entry);
  return (
    <span className="stackops-api-mark" style={{ "--hue": kind.hue, "--size": `${size}px` } as React.CSSProperties} title={kind.word}>
      {kind.letter}
    </span>
  );
}

// A module, as the heading of what it holds: its dotted name, what it says of itself, how many entries it has, and the arrow that opens it.
function moduleRow(item: BrowseItem, { narrowed, term, picked, isOpen, onToggle }: BrowseOptions) {
  const { entry, held, shown } = item;
  const open = narrowed || isOpen(entry);
  const total = entry.members.length;
  const fold =
    narrowed || total === 0 ? (
      <span className="stackops-api-fold" />
    ) : (
      <button
        className="stackops-api-fold"
        type="button"
        aria-expanded={open}
        aria-label={`${open ? "Close" : "Open"} ${entry.name}`}
        onClick={() => onToggle(entry)}
      >
        {icon("chevron", 14)}
      </button>
    );
  return (
    <li key={entry.name} className={`stackops-api-row module${entry.name === picked ? " picked" : ""}${held ? " held" : ""}`}>
      {fold}
      <a className="stackops-api-link" href={entryAddress(entry.name)} aria-current={entry.name === picked ? "true" : undefined}>
        {kindMark(entry)}
        <span className="stackops-api-text">
          <code className="stackops-api-name">{highlight(entry.name, term)}</code>
          {(entry.help || entry.holds) && (
            <span className="stackops-api-blurb">
              <span>{highlight(entry.help || entry.holds, term)}</span>
            </span>
          )}
        </span>
        <span className="stackops-api-marks">
          <b title={narrowed && shown !== total ? `${shown} of its ${countEntries(total)} fit` : `${countEntries(total)} in this module`}>
            {narrowed && shown !== total ? `${shown} of ${total}` : String(total)}
          </b>
        </span>
      </a>
    </li>
  );
}

// One thing to import: what it is, its name, how it is called, and its one-line description. In a list by name it also says where it is from.
function memberRow(item: BrowseItem, { term, picked, flat }: BrowseOptions) {
  const { entry, depth, match } = item;
  const calls = entry.signature.replace(/^(async )?def |^class /, "");
  return (
    <li
      key={entry.name}
      className={`stackops-api-row${entry.name === picked ? " picked" : ""}`}
      style={{ "--depth": flat ? 0 : depth } as React.CSSProperties}
    >
      <span className="stackops-api-fold" />
      <a className="stackops-api-link" href={entryAddress(entry.name)} aria-current={entry.name === picked ? "true" : undefined}>
        {kindMark(entry)}
        <span className="stackops-api-text">
          <span className="stackops-api-title">
            <strong>{highlight(entry.short, term)}</strong>
            {calls && calls !== entry.short && <code>{highlight(calls.slice(entry.short.length), term)}</code>}
          </span>
          {(entry.help || flat) && (
            <span className="stackops-api-blurb">
              {flat && <code>{entry.module}</code>}
              {entry.help && <span>{highlight(entry.help, term)}</span>}
            </span>
          )}
          {match.place === "story" && <em>Found in its description</em>}
          {match.place === "file" && (
            <em>
              <span>{"Found in "}</span>
              <code>{highlight(entry.file, term)}</code>
            </em>
          )}
        </span>
        <span className="stackops-api-marks">{entry.fresh && pill("Not shipped yet", "warn")}</span>
      </a>
    </li>
  );
}

// The rows as a list element. `term` is the first typed word, which is the one marked in the text.
export function renderRows(items: BrowseItem[], options: BrowseOptions) {
  return <ul className="stackops-api-rows">{items.map(item => (item.entry.isModule ? moduleRow(item, options) : memberRow(item, options)))}</ul>;
}
