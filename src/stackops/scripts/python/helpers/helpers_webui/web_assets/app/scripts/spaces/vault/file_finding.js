import { h } from "/assets/scripts/dom.js";
import { pill } from "../../widgets.js";
import { itemKey, placeSteps } from "./file_words.js";
import { mark } from "./tools_kit.js";

const PLACES_AT_FIRST = 4;
// The rules whose place is put right in the file's own text and not in a login's form: the form would quietly keep one of the two.
const TEXT_ONLY = new Set(["twice"]);
// The rules a text editor is the way to: what the vault refuses, and what only shows in the file's own text.
const opensFile = (finding) => (finding.level === "bad" && finding.rule !== "opens" && finding.rule !== "foreign" && finding.rule !== "folder") || finding.rule === "twice" || finding.rule === "version";

// Where one thing is: the login, the secret and the name that lead to it, what sets it apart, and its line in the file.
function placeWords(place) {
  const steps = placeSteps(place);
  return [
    steps.length > 0 && h("span", { class: "vault-file-steps" }, steps.flatMap((step, index) => [index > 0 && h("i", { "aria-hidden": "true", text: "›" }), h("span", { text: step })])),
    place.note && h("span", { class: "vault-file-aside", text: place.note }),
    place.line > 0 && h("span", { class: "vault-file-line", title: "The line of the file this is on", text: `line ${place.line}` }),
  ];
}

// What can be done about one place: the secret replaced where it is overdue, the login opened in its form where the file's logins read.
function placeActions({ file, report, finding, place, fixes }) {
  const inForm = report.editable && place.login >= 0 && place.login_name !== "" && !TEXT_ONLY.has(finding.rule);
  return [(finding.rule === "due" || finding.rule === "soon") && inForm && place.secret_name !== "" && fixes.replaceButton(file, place), inForm && fixes.editButton(file, place)];
}

// One thing the check found: what is wrong, what follows from it, where it is, and what puts it right. A finding in one place names the
// place above its sentence; one in several lists them under it, each with its own way to it. `added` holds what the last check found new.
export function findingCard({ file, report, finding, fixes, added }) {
  const fresh = (place) => added.has(itemKey(finding, place));
  const context = { file, report, finding, fixes };
  const only = finding.places.length === 1 ? finding.places[0] : null;
  const rows = finding.places.map((place) => h("li", { class: "vault-file-place" }, placeWords(place), fresh(place) && pill("New", "accent"), h("span", { class: "spacer" }), placeActions({ ...context, place })));
  const list = h("ul", { class: "vault-file-places" }, rows.slice(0, PLACES_AT_FIRST));
  const more = rows.length > PLACES_AT_FIRST && h("button", {
    class: "link vault-file-more", type: "button", text: `Show all ${rows.length}`,
    onclick: () => {
      list.replaceChildren(...rows);
      more.remove();
    },
  });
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
      h(
        "div",
        { class: "vault-file-item-actions" },
        finding.fix && fixes.repairButton(file, finding),
        only && placeActions({ ...context, place: only }),
        finding.rule === "examples" && report.editable && fixes.loginsButton(),
        opensFile(finding) && fixes.openButton(file, finding.level === "bad" ? "Open the file to repair it" : "Open the file"),
        fixes.askButton(file, finding.rule),
      ),
    ),
  );
}
