import { useState } from "react";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { plural } from "../../words";
import { itemKey, placeSteps } from "./file_words";

type ReportItem = { key: string; standing: string; title: string; where: string };

const SHOWN_AT_FIRST = 4;
const clock = (seconds: number) => new Date(seconds * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

// Everything a check found, one entry per place: a finding about six values is six things that can each be put right. A place is known by
// the names that lead to it and by where it stands in the file, since either can change between two checks: a login is renamed, or one
// before it is deleted. It counts as the same place while one of the two still fits.
function itemsOf(report: Wire.VaultFileReport) {
  const items = new Map<string, ReportItem>();
  for (const finding of report.findings) {
    for (const place of finding.places.length > 0 ? finding.places : [null]) {
      const key = itemKey(finding, place);
      const standing = place ? itemKey(finding, { key: `#${place.login}/${place.secret}/${place.field}` }) : key;
      items.set(key, { key, standing, title: finding.title, where: place ? placeSteps(place).join(" › ") : "" });
    }
  }
  return [...items.values()];
}

// What is different between two checks of one file: what was put right and what is new. `asked` says the person pressed for this check,
// so "nothing changed" is an answer worth giving.
export function changesBetween(before: Wire.VaultFileReport, after: Wire.VaultFileReport, asked: boolean) {
  const [old, now] = [itemsOf(before), itemsOf(after)];
  const known = (items: ReportItem[]) => new Set(items.flatMap(item => [item.key, item.standing]));
  const [then, here] = [known(old), known(now)];
  return {
    asked,
    since: before.checked,
    edited: before.version !== after.version,
    fixed: old.filter(item => !here.has(item.key) && !here.has(item.standing)),
    added: now.filter(item => !then.has(item.key) && !then.has(item.standing)),
  };
}

function row(item: ReportItem, tone: string, lead: string) {
  return (
    <li key={item.key} className={`vault-file-change ${tone}`}>
      {icon(tone === "good" ? "check" : "plus", 13)}
      <span>
        {lead && <b>{lead}</b>}
        {item.title}
        {item.where && <em>{` · ${item.where}`}</em>}
      </span>
    </li>
  );
}

// The line under a file's verdict that says what the last check changed. Nothing is drawn where there is nothing to say.
export function Changes({ changes }: { changes?: ReturnType<typeof changesBetween> }) {
  const [all, setAll] = useState(false);
  if (!changes) return null;
  const { fixed, added, since, asked, edited } = changes;
  if (fixed.length === 0 && added.length === 0) {
    if (!asked) return null;
    return (
      <div className="vault-file-changes same" role="status">
        {icon("refresh", 15)}
        <p>
          <strong>{`Nothing has changed since the check at ${clock(since)}. `}</strong>
          {edited ? "The file was edited in between, without touching anything the check looks at." : "The file is as it was."}
        </p>
      </div>
    );
  }
  const rows = [...fixed.map(item => row(item, "good", "")), ...added.map(item => row(item, "new", "New: "))];
  return (
    <div className={`vault-file-changes ${added.length > 0 ? "mixed" : "better"}`} role="status">
      <header>
        {icon("refresh", 15)}
        <strong>{`Since the check at ${clock(since)}`}</strong>
        {fixed.length > 0 && <span className="pill good">{`${plural(fixed.length, "thing")} put right`}</span>}
        {added.length > 0 && <span className="pill warn">{`${added.length} new`}</span>}
      </header>
      <ul>{all ? rows : rows.slice(0, SHOWN_AT_FIRST)}</ul>
      {!all && rows.length > SHOWN_AT_FIRST && (
        <button className="link" type="button" onClick={() => setAll(true)}>
          Show all {rows.length}
        </button>
      )}
    </div>
  );
}

export { clock };
