import type { FileActions } from "./file_fixes";
import type * as Wire from "../../../../api/contracts";
import { h } from "../../../../scripts/dom";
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
    steps.length > 0 && h("span", { class: "vault-file-steps" }, steps.flatMap((step, index) => [index > 0 && h("i", { "aria-hidden": "true", text: "›" }), h("span", { text: step })])),
    place.line > 0 && h("span", { class: "vault-file-line", title: "The line of the file this is on", text: `line ${place.line}` }),
    place.note && h("span", { class: "vault-file-aside", text: place.note }),
  ];
}

// What can be done about one place: the secret replaced where it is overdue, the login opened in its form where the file's logins read.
function placeActions({ file, report, finding, place, fixes }: Finding & { place: Wire.VaultFindingPlace }) {
  const inForm = report.editable && place.login >= 0 && place.login_name !== "" && !TEXT_ONLY.has(finding.rule);
  return [(finding.rule === "due" || finding.rule === "soon") && inForm && place.secret_name !== "" && fixes.replaceButton(file, place), inForm && fixes.editButton(file, place)];
}

// One thing the check found: what is wrong, what follows from it, where it is, and what puts it right. A finding in one place names the
// place above its sentence; one in several lists them under it, each with its own way to it. `added` holds what the last check found new.
export function findingCard({ file, report, finding, fixes, added }: Finding & { added: Set<string> }) {
  const fresh = (place: Wire.VaultFindingPlace | null) => added.has(itemKey(finding, place));
  const context = { file, report, finding, fixes };
  const only = finding.places.length === 1 ? finding.places[0] : null;
  const rows = finding.places.map((place) => h("li", { class: "vault-file-place" }, placeWords(place), fresh(place) && pill("New", "accent"), h("span", { class: "spacer" }), placeActions({ ...context, place })));
  const list = h("ul", { class: "vault-file-places" }, rows.slice(0, PLACES_AT_FIRST));
  const more = rows.length > PLACES_AT_FIRST && h("button", {
    class: "link vault-file-more", type: "button", text: `Show all ${rows.length}`,
    onclick: () => {
      list.replaceChildren(...rows);
      if (more) more.remove();
    },
  });
  const actions = [
    finding.fix && fixes.repairButton(file, finding),
    only && placeActions({ ...context, place: only }),
    finding.rule === "examples" && report.editable && fixes.loginsButton(),
    TEXT_RULES.has(finding.rule) && fixes.openButton(file),
  ].flat().filter(Boolean);
  return h(
    "article",
    { class: `vault-file-item ${finding.level}`, "data-rule": finding.rule },
    mark(finding.level),
    h(
      "div",
      { class: "vault-file-item-text" },
      only && h("div", { class: "vault-file-spot" }, placeWords(only)),
      h("h4", {}, finding.title, (finding.places.length === 0 ? fresh(null) : only && fresh(only)) && pill("New", "accent")),
      finding.why && h("p", { text: finding.why }),
      !only && rows.length > 0 && list,
      more,
      finding.said && h("details", { class: "vault-file-said" }, h("summary", { text: "The check's own words" }), h("code", { text: finding.said })),
      actions.length > 0 && h("div", { class: "vault-file-item-actions" }, actions),
    ),
    // Beside the finding and not among its repairs: it explains, where the buttons under the finding put right.
    fixes.askButton(file, finding.rule),
  );
}
