import type { BrowseItem, BrowseEntry, BrowseOptions } from "./model";
import { h, icon } from "../../../../../scripts/dom";
import { highlight, pill } from "../../../widgets";
import { countEntries, entryAddress, kindOf } from "./words";

// The mark of what an entry is: a letter on its kind's colour.
export function kindMark(entry: BrowseEntry, size: number = 26) {
  const kind = kindOf(entry);
  return h("span", { class: "stackops-api-mark", style: `--hue:${kind.hue};--size:${size}px`, title: kind.word, text: kind.letter });
}

// A module, as the heading of what it holds: its dotted name, what it says of itself, how many entries it has, and the arrow that opens it.
function moduleRow(item: BrowseItem, { narrowed, term, picked, isOpen, onToggle }: BrowseOptions) {
  const { entry, held, shown } = item;
  const open = narrowed || isOpen(entry);
  const total = entry.members.length;
  const fold =
    narrowed || total === 0
      ? h("span", { class: "stackops-api-fold" })
      : h("button", { class: "stackops-api-fold", type: "button", "aria-expanded": String(open), "aria-label": `${open ? "Close" : "Open"} ${entry.name}`, onclick: () => onToggle(entry) }, icon("chevron", 14));
  return h(
    "li",
    { class: `stackops-api-row module${entry.name === picked ? " picked" : ""}${held ? " held" : ""}` },
    fold,
    h(
      "a",
      { class: "stackops-api-link", href: entryAddress(entry.name), "aria-current": entry.name === picked ? "true" : undefined },
      kindMark(entry),
      h("span", { class: "stackops-api-text" }, h("code", { class: "stackops-api-name" }, highlight(entry.name, term)), (entry.help || entry.holds) && h("span", { class: "stackops-api-blurb" }, h("span", {}, highlight(entry.help || entry.holds, term)))),
      h("span", { class: "stackops-api-marks" }, h("b", { title: narrowed && shown !== total ? `${shown} of its ${countEntries(total)} fit` : `${countEntries(total)} in this module`, text: narrowed && shown !== total ? `${shown} of ${total}` : String(total) })),
    ),
  );
}

// One thing to import: what it is, its name, how it is called, and its one-line description. In a list by name it also says where it is from.
function memberRow(item: BrowseItem, { term, picked, flat }: BrowseOptions) {
  const { entry, depth, match } = item;
  const calls = entry.signature.replace(/^(async )?def |^class /, "");
  return h(
    "li",
    { class: `stackops-api-row${entry.name === picked ? " picked" : ""}`, style: `--depth:${flat ? 0 : depth}` },
    h("span", { class: "stackops-api-fold" }),
    h(
      "a",
      { class: "stackops-api-link", href: entryAddress(entry.name), "aria-current": entry.name === picked ? "true" : undefined },
      kindMark(entry),
      h(
        "span",
        { class: "stackops-api-text" },
        h("span", { class: "stackops-api-title" }, h("strong", {}, highlight(entry.short, term)), calls && calls !== entry.short && h("code", {}, highlight(calls.slice(entry.short.length), term))),
        (entry.help || flat) && h("span", { class: "stackops-api-blurb" }, flat && h("code", { text: entry.module }), entry.help && h("span", {}, highlight(entry.help, term))),
        match.place === "story" && h("em", { text: "Found in its description" }),
        match.place === "file" && h("em", {}, h("span", { text: "Found in " }), h("code", {}, highlight(entry.file, term))),
      ),
      h("span", { class: "stackops-api-marks" }, entry.fresh && pill("Not shipped yet", "warn")),
    ),
  );
}

// The rows as a list element. `term` is the first typed word, which is the one marked in the text.
export function renderRows(items: BrowseItem[], options: BrowseOptions) {
  return h("ul", { class: "stackops-api-rows" }, items.map((item) => (item.entry.isModule ? moduleRow(item, options) : memberRow(item, options))));
}
