import { useState, Children } from "react";
import type { FileActions } from "./file_fixes";
import type * as Wire from "../../../../api/contracts";
import { pill } from "../../widgets";
import { itemKey, placeSteps } from "./file_words";
import { mark } from "./tools_kit";

type Finding = { file: Wire.VaultFileNamed; report: Wire.VaultFileReport; finding: Wire.VaultFinding; fixes: FileActions };

const PLACES_AT_FIRST = 4;
// The rules whose place is put right in the file's own text and not in a login's form: the form would quietly keep one of the two.
const TEXT_ONLY = new Set(["twice"]);
// The rules whose way out is a text editor, beyond what the vault refuses: those share one button, at the head of their group.
const TEXT_RULES = new Set(["twice", "version"]);

// Where one thing is: the login, the secret and the name that lead to it, what sets it apart, and its line in the file.
function placeWords(place: Wire.VaultFindingPlace) {
  const steps = placeSteps(place);
  return [
    steps.length > 0 && (
      <span className="vault-file-steps">
        {Children.toArray(steps.flatMap((step, index) => [index > 0 && <i aria-hidden="true">›</i>, <span>{step}</span>]))}
      </span>
    ),
    place.line > 0 && <span className="vault-file-line" title="The line of the file this is on">{`line ${place.line}`}</span>,
    place.note && <span className="vault-file-aside">{place.note}</span>,
  ];
}

// What can be done about one place: the secret replaced where it is overdue, the login opened in its form where the file's logins read.
function placeActions({ file, report, finding, place, fixes }: Finding & { place: Wire.VaultFindingPlace }) {
  const inForm = report.editable && place.login >= 0 && place.login_name !== "" && !TEXT_ONLY.has(finding.rule);
  return [
    (finding.rule === "due" || finding.rule === "soon") && inForm && place.secret_name !== "" && fixes.replaceButton(file, place),
    inForm && fixes.editButton(file, place),
  ];
}

// One thing the check found: what is wrong, what follows from it, where it is, and what puts it right. A finding in one place names the
// place above its sentence; one in several lists them under it, each with its own way to it. `added` holds what the last check found new.
export function FindingCard({ file, report, finding, fixes, added }: Finding & { added: Set<string> }) {
  const [all, setAll] = useState(false);
  const fresh = (place: Wire.VaultFindingPlace | null) => added.has(itemKey(finding, place));
  const context = { file, report, finding, fixes };
  const only = finding.places.length === 1 ? finding.places[0] : null;
  const rows = finding.places.map((place, index) => (
    <li key={index} className="vault-file-place">
      <span className="vault-file-place-words">
        {Children.toArray(placeWords(place))}
        {fresh(place) && pill("New", "accent")}
      </span>
      <span className="vault-file-place-actions">{Children.toArray(placeActions({ ...context, place }))}</span>
    </li>
  ));
  const actions = [
    finding.fix && fixes.repairButton(file, finding),
    only && placeActions({ ...context, place: only }),
    finding.rule === "examples" && report.editable && fixes.loginsButton(),
    TEXT_RULES.has(finding.rule) && fixes.openButton(file),
  ]
    .flat()
    .filter(Boolean);
  return (
    <article className={`vault-file-item ${finding.level}`} data-rule={finding.rule}>
      {mark(finding.level)}
      <div className="vault-file-item-text">
        {only && <div className="vault-file-spot">{Children.toArray(placeWords(only))}</div>}
        <h4>
          {finding.title}
          {(finding.places.length === 0 ? fresh(null) : only && fresh(only)) && pill("New", "accent")}
        </h4>
        {finding.why && <p>{finding.why}</p>}
        {!only && rows.length > 0 && <ul className="vault-file-places">{all ? rows : rows.slice(0, PLACES_AT_FIRST)}</ul>}
        {!all && rows.length > PLACES_AT_FIRST && (
          <button className="link vault-file-more" type="button" onClick={() => setAll(true)}>
            Show all {rows.length}
          </button>
        )}
        {finding.said && (
          <details className="vault-file-said">
            <summary>Details</summary>
            <code>{finding.said}</code>
          </details>
        )}
        {actions.length > 0 && <div className="vault-file-item-actions">{Children.toArray(actions)}</div>}
      </div>
    </article>
  );
}
