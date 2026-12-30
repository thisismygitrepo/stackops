import type { BrowseItem, BrowseOptions } from "./model";
import { h, icon } from "../../../../../scripts/dom";
import { emojiTile, highlight, pill } from "../../../widgets";
import { plural } from "../../../words";
import { nodeAddress } from "./words";

// What the search found a row by, when that is not on the row already: an option's own words, or the file its code is in.
function whyOf({ row, match }: BrowseItem, term: string) {
  if (match.place === "options" && match.option) {
    const name = match.option.flags[0] ?? match.option.name;
    return h("em", {}, h("code", {}, highlight(name, term)), h("span", {}, highlight(match.option.help || "An option of this command", term)));
  }
  if (match.place === "file") return h("em", {}, h("span", { text: "Its code is in " }), h("code", {}, highlight(row.file, term)));
  // The row shows one line of the description. A word found further down in it is nowhere on the row, so the row says where it was.
  if (match.place === "story" && term && !`${row.blurb} ${row.title}`.toLowerCase().includes(term)) return h("em", {}, h("span", { text: "Found in its full description" }));
  return null;
}

// One collection or command. In the tree it sits under its collection, indented, and a collection has the arrow that opens it. In a list it
// stands alone, so it is named by its whole path.
function rowOf(item: BrowseItem, { tree, narrowed, term, picked, isOpen, onToggle, arrangement }: BrowseOptions) {
  const { row, held } = item;
  const open = !row.isCommand && (narrowed || isOpen(row));
  const fold =
    tree && !row.isCommand && !narrowed
      ? h("button", { class: "stackops-commands-fold", type: "button", "aria-expanded": String(open), "aria-label": `${open ? "Close" : "Open"} ${row.title}`, onclick: () => onToggle(row) }, icon("chevron", 14))
      : h("span", { class: "stackops-commands-fold" });
  const marks = [
    row.absent && pill("Not on this install", "warn"),
    row.isCommand && row.page && pill(row.page, "accent"),
    row.isCommand && arrangement === "options" && pill(plural(row.options.length, "option")),
    !row.isCommand && h("b", { title: `${plural(row.commands, "command")} inside`, text: row.commands.toLocaleString() }),
  ];
  return h(
    "li",
    { class: `stackops-commands-row${row.path === picked ? " picked" : ""}${held ? " held" : ""}${row.isCommand ? "" : " collection"}${open ? " open" : ""}`, style: `--depth:${tree ? row.depth - 1 : 0}` },
    fold,
    h(
      "a",
      { class: "stackops-commands-link", href: nodeAddress(row.path), "aria-current": row.path === picked ? "true" : undefined },
      emojiTile(row.node.icon || (row.isCommand ? "▫️" : "🗂️"), row.top.path, 30),
      h(
        "span",
        { class: "stackops-commands-text" },
        h("span", { class: "stackops-commands-name" }, h("strong", {}, highlight(row.title, term)), h("code", {}, highlight(tree ? row.node.name : row.path, term))),
        h("span", { class: "stackops-commands-blurb" }, highlight(row.blurb, term)),
        whyOf(item, term),
      ),
      h("span", { class: "stackops-commands-marks" }, marks),
    ),
  );
}

// The rows as a list element. `term` is the first typed word, which is the one marked in the text.
export function renderRows(items: BrowseItem[], options: BrowseOptions) {
  return h("ul", { class: `stackops-commands-rows${options.tree ? " tree" : ""}` }, items.map((item) => rowOf(item, options)));
}
