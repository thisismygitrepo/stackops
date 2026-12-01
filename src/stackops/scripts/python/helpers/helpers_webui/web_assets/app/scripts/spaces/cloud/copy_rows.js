import { h, icon } from "/assets/scripts/dom.js";
import { button, highlight, pill } from "../../widgets.js";
import { formatBytes, relativeTime } from "../../words.js";
import { treatmentsOf } from "./copy_words.js";

// How a file was treated before it was uploaded, as marks beside its name: read from the name alone, which is all a listing tells.
export function treatmentMarks(name) {
  const { locked, packed } = treatmentsOf(name);
  return [packed && h("span", { class: "cloud-copy-treated", title: "An archive: one file that holds others" }, icon("cube", 12), "Archive"), locked && h("span", { class: "cloud-copy-treated", title: "Locked: it was encrypted before it was uploaded" }, icon("lock", 12), "Locked")].filter(Boolean);
}

// One line of a cloud folder. A folder is the way into itself; for a download it can also be taken whole. A file is what a download picks,
// and for an upload it only shows what is there, marked when it has the name of what is about to arrive.
// `context` is `{ way, term, marked, picked, onEnter(entry), onPick(entry) }`.
export function rowOf(entry, { way, term, marked, picked, onEnter, onPick }) {
  const facts = [entry.kind === "file" && entry.size !== null && formatBytes(entry.size), entry.modified !== null && `changed ${relativeTime(entry.modified)}`].filter(Boolean).join(" · ");
  const chosen = picked?.name === entry.name;
  const glyph = h("span", { class: "cloud-copy-row-glyph" }, icon(entry.kind === "folder" ? "folder" : "report", 16));
  const text = h("span", { class: "cloud-copy-row-text" }, h("strong", { title: entry.name }, highlight(entry.name, term)), facts && h("span", { text: facts }));
  const same = entry.name === marked && pill("Same name", "warn");
  if (entry.kind === "folder") {
    return h(
      "li",
      { class: `cloud-copy-row folder${chosen ? " chosen" : ""}` },
      h("button", { class: "cloud-copy-row-main", type: "button", title: `Open ${entry.name}`, onclick: () => onEnter(entry) }, glyph, text, same, icon("chevron", 14)),
      way === "download" && button({ label: chosen ? "Chosen" : "Take it whole", small: true, tone: chosen ? "primary" : "plain", title: `Download the folder ${entry.name} with everything in it`, onclick: () => onPick(entry) }),
    );
  }
  if (way === "upload") return h("li", { class: `cloud-copy-row still${same ? " same" : ""}` }, h("span", { class: "cloud-copy-row-main" }, glyph, text, same));
  return h(
    "li",
    { class: `cloud-copy-row${chosen ? " chosen" : ""}` },
    h("button", { class: "cloud-copy-row-main", type: "button", "aria-pressed": String(chosen), onclick: () => onPick(entry) }, h("i", { class: "cloud-copy-dot" }), glyph, text, treatmentMarks(entry.name)),
  );
}
