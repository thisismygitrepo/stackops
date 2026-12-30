import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { highlight, pill } from "../../widgets";
import { formatBytes, relativeTime } from "../../words";
import { treatmentsOf, type CopyWay } from "./copy_words";

export type RowOptions = {
  way: CopyWay;
  term: string;
  marked: string;
  picked: Wire.CloudCopyListingRemoteEntry | null;
  onEnter: (entry: Wire.CloudCopyListingRemoteEntry) => void;
  onPick: (entry: Wire.CloudCopyListingRemoteEntry) => void;
};

// How a file was treated before it was uploaded, as marks beside its name: read from the name alone, which is all a listing tells.
export function treatmentMarks(name: string) {
  const { locked, packed } = treatmentsOf(name);
  return [
    packed && (
      <span key="archive" className="cloud-copy-treated" title="An archive: one file that holds others">
        {icon("cube", 12)}Archive
      </span>
    ),
    locked && (
      <span key="locked" className="cloud-copy-treated" title="Locked: it was encrypted before it was uploaded">
        {icon("lock", 12)}Locked
      </span>
    ),
  ].filter(Boolean);
}

// One line of a cloud folder. A folder is the way into itself; for a download it can also be taken whole. A file is what a download picks,
// and for an upload it only shows what is there, marked when it has the name of what is about to arrive.
// `context` is `{ way, term, marked, picked, onEnter(entry), onPick(entry) }`.
export function rowOf(entry: Wire.CloudCopyListingRemoteEntry, { way, term, marked, picked, onEnter, onPick }: RowOptions) {
  const facts = [
    entry.kind === "file" && entry.size !== null && formatBytes(entry.size),
    entry.modified !== null && `changed ${relativeTime(entry.modified)}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const chosen = picked?.name === entry.name;
  const glyph = <span className="cloud-copy-row-glyph">{icon(entry.kind === "folder" ? "folder" : "report", 16)}</span>;
  const text = (
    <span className="cloud-copy-row-text">
      <strong title={entry.name}>{highlight(entry.name, term)}</strong>
      {facts && <span>{facts}</span>}
    </span>
  );
  const same = entry.name === marked && pill("Same name", "warn");
  if (entry.kind === "folder") {
    // The circle takes the folder whole, the rest of the line leads into it.
    const whole = way === "download" && (
      <button
        className="cloud-copy-row-pick"
        type="button"
        aria-pressed={chosen}
        title={`Take the whole folder ${entry.name}`}
        aria-label={`Take the whole folder ${entry.name}`}
        onClick={() => onPick(entry)}
      >
        <i className="cloud-copy-dot" />
      </button>
    );
    return (
      <li key={entry.name} className={`cloud-copy-row folder${chosen ? " chosen" : ""}`}>
        {whole}
        <button className="cloud-copy-row-main" type="button" title={`Open ${entry.name}`} onClick={() => onEnter(entry)}>
          {glyph}
          {text}
          {same}
          {icon("chevron", 14)}
        </button>
      </li>
    );
  }
  if (way === "upload")
    return (
      <li key={entry.name} className={`cloud-copy-row still${same ? " same" : ""}`}>
        <span className="cloud-copy-row-main">
          {glyph}
          {text}
          {same}
        </span>
      </li>
    );
  return (
    <li key={entry.name} className={`cloud-copy-row${chosen ? " chosen" : ""}`}>
      <button className="cloud-copy-row-main" type="button" aria-pressed={chosen} onClick={() => onPick(entry)}>
        <i className="cloud-copy-dot" />
        {glyph}
        {text}
        {treatmentMarks(entry.name)}
      </button>
    </li>
  );
}
