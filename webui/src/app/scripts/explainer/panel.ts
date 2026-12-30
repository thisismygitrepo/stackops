import { h, icon } from "../../../scripts/dom";

import type { Explanation, Variant } from "./catalog";

// A sentence with code in it: what stands between two backticks is set as code.
const prose = (text: string) => text.split("`").map((piece, index: number) => (index % 2 === 1 ? h("code", { text: piece }) : piece));

// Something the words give once, or once for each choice the explainer offers (`{ pw: ..., key: ... }`): one node, or one for each choice
// marked with it, of which the stage shows the picked one.
function perChoice<T extends string | boolean>(value: Variant<T> | undefined, make: (value: T) => HTMLElement) {
  if (value === undefined) return [];
  if (typeof value !== "object") return [make(value)];
  return Object.entries(value).map(([choice, given]) => {
    const node = make(given);
    node.dataset.variant = choice;
    return node;
  });
}

const head = (title: string, aside?: string) => h("header", { class: "ex-part-head" }, h("strong", { text: title }), aside && h("span", { text: aside }));

const overviewPart = (words: Explanation) =>
  h("section", { class: "ex-part" }, head(words.headline), words.lead.map((text: string) => h("p", {}, prose(text))), h("p", { class: "ex-hint", text: "Pick a number for that step, or press Play to watch them in order." }));

const stepPart = (step: Explanation["steps"][number], index: number) =>
  h(
    "section",
    { class: `ex-part ex-stepped ex-tone-${step.tone}` },
    head(`${index + 1}. ${step.name}`, step.where),
    perChoice(step.text, (text: string) => h("p", {}, prose(text))),
    perChoice(step.command, (text: string) => h("code", { class: "ex-command", text })),
    perChoice(step.sees, (text: string) => h("p", { class: "ex-sees" }, icon("eye", 14), h("span", {}, prose(text)))),
  );

// Who holds what: a row for each place, a column for each thing, a filled dot where the place holds it.
function ledgerPart(ledger: NonNullable<Explanation["ledger"]>) {
  const dot = (holds: boolean) => h("i", { class: holds ? "ex-yes" : "ex-no", role: "img", "aria-label": holds ? "yes" : "no" });
  const row = ([place, ...holdings]: NonNullable<Explanation["ledger"]>["rows"][number]) => h("tr", {}, h("th", { text: place }), holdings.map((holds, index) => h("td", { class: `ex-tone-${ledger.columns[index].tone}` }, perChoice(holds, dot))));
  return h(
    "section",
    { class: "ex-part" },
    head(ledger.title, ledger.when),
    h("table", { class: "ex-ledger" }, h("thead", {}, h("tr", {}, h("th"), ledger.columns.map((column) => h("th", {}, perChoice(column.name, (text: string) => h("span", { text })))))), h("tbody", {}, ledger.rows.map(row))),
    ledger.notes.flatMap((note) => perChoice(note, (text: string) => h("p", { class: "ex-sees" }, h("span", {}, prose(text))))),
  );
}

// The parts of the panel beside a drawing, by the name the stage shows them under: "all", the number of each step, and "ledger" when the
// explainer has one.
export function buildParts(words: Explanation) {
  const parts = new Map([["all", overviewPart(words)]]);
  words.steps.forEach((step: Explanation["steps"][number], index: number) => parts.set(String(index + 1), stepPart(step, index)));
  if (words.ledger) parts.set("ledger", ledgerPart(words.ledger));
  return parts;
}
