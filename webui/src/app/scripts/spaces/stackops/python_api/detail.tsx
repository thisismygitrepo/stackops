import { useState } from "react";
import type { BrowseEntry } from "./model";
import type * as Wire from "../../../../../api/contracts";
import { icon, tildify } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { button, copyChip, pill, sectionHead } from "../../../widgets";
import { CopyButton } from "../commands/copy_button";
import { go } from "../words";
import { Explanation, Explain } from "./explain";
import { kindMark } from "./list";
import { countEntries, entryAddress, importLine, kindOf, tabAddress } from "./words";

// The way back to the list, for a window too narrow to show the list and what is picked side by side (the stylesheet shows it only then).
const backToList = () => button({ label: "The whole list", glyph: "back", small: true, onclick: () => go(tabAddress("browse")) });

// Where an entry's code and its docs are. Inside a source folder these are files to open; in an installed package they only name the place.
function placeOf(entry: BrowseEntry, sourceFolder: string | null) {
  if (!entry.file) return null;
  const whole = (path: string) => (sourceFolder ? `${sourceFolder}/${path}` : path);
  const shown = (path: string) => (sourceFolder ? tildify(whole(path), state.boot.home) : path);
  return (
    <section>
      {sectionHead("Where it lives")}
      <dl className="facts stackops-api-places">
        <dt>Code</dt>
        <dd>
          {copyChip(
            entry.line ? `${whole(entry.file)}:${entry.line}` : whole(entry.file),
            entry.line ? `${shown(entry.file)}, line ${entry.line}` : shown(entry.file),
          )}
        </dd>
        {entry.pages.length > 0 && <dt>Docs</dt>}
        {entry.pages.length > 0 && <dd>{entry.pages.map(page => copyChip(whole(page), shown(page)))}</dd>}
      </dl>
      {!sourceFolder && (
        <p className="dim">This copy of StackOps is installed as a package, so these are places in the source, not files to open here.</p>
      )}
    </section>
  );
}

// Why the entry is in the list: what the docs say of its module, and the rules followed for this one name when asked.
function Reason({ entry, view }: { entry: BrowseEntry; view: Wire.ApiView }) {
  const reason = view.reasons[entry.module];
  const [show, setShow] = useState(false);
  const ask = button({ label: "Follow the rules for it", glyph: "search", small: true, onclick: () => setShow(true) });
  const steps = show && <Explanation name={entry.name} />;
  const named =
    reason && !reason.whole
      ? `The docs import only ${reason.named.join(", ")} from its module. They do not name the module as a whole.`
      : "The docs name its module as a whole, so every public class, function and constant in it is listed.";
  return (
    <section>
      {sectionHead("Why it is listed")}
      <p className="stackops-api-story">
        {reason ? named : "This copy is installed as a package and holds the finished list, not the docs it was chosen from."}
      </p>
      {view.live && <div className="stackops-api-actions">{ask}</div>}
      {steps}
    </section>
  );
}

function insideOf(title: string, entries: BrowseEntry[]) {
  if (entries.length === 0) return null;
  return (
    <section>
      {sectionHead(title, <span className="count">{countEntries(entries.length)}</span>)}
      <ul className="stackops-api-inside">
        {entries.map(child => (
          <li>
            <a href={entryAddress(child.name)}>
              {kindMark(child, 20)}
              <strong>{child.short}</strong>
              {child.help && <span>{child.help}</span>}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function entryCard(entry: BrowseEntry, view: Wire.ApiView) {
  const line = importLine(entry);
  const owner = entry.kind === "method" ? entry.owner.slice(entry.module.length + 1) : "";
  const story = entry.doc && entry.doc.trim() !== entry.help ? entry.doc.trim() : entry.help;
  return [
    <header className="stackops-api-head">
      {kindMark(entry, 46)}
      <div>
        <span className="overline">{entry.isModule ? "Python API" : entry.module}</span>
        <h3>{entry.isModule ? entry.name : entry.short}</h3>
        <div className="stackops-api-pills">
          {pill(kindOf(entry).word)}
          {entry.fresh && pill("Not in the shipped list yet", "warn")}
        </div>
      </div>
    </header>,
    <section>
      {sectionHead("Import it")}
      <div className="stackops-api-line">
        {icon("code", 16)}
        <code>{line}</code>
        {<CopyButton text={line} />}
      </div>
      {owner && <p className="dim">{`A method of ${owner}. Import the class, then call ${entry.short} on one of its objects.`}</p>}
    </section>,
    entry.signature && (
      <section>
        {sectionHead("How it is called")}
        <pre className="stackops-api-signature">{entry.signature}</pre>
      </section>
    ),
    <section>
      {sectionHead("What it says of itself")}
      <p className={`stackops-api-story${story ? "" : " dim"}`}>{story || "Its code has no description."}</p>
    </section>,
    insideOf(entry.isModule ? "What it holds" : "Its methods", entry.children),
    placeOf(entry, view.source_folder),
    <Reason entry={entry} view={view} />,
  ];
}

export function Detail({ entry, view, explain }: { entry?: BrowseEntry; view: Wire.ApiView; explain?: { name?: string } }) {
  return (
    <aside key={entry?.name} className="stackops-api-detail">
      {entry ? (
        <article className="stackops-api-card">
          <div className="stackops-api-back">{backToList()}</div>
          {entryCard(entry, view)}
        </article>
      ) : (
        <Explain view={view} arrival={explain} />
      )}
    </aside>
  );
}
