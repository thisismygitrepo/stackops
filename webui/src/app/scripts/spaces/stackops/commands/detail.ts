import type { BrowseModel, BrowseEntry } from "./model";
import type { AppContext } from "../../../context";
import type { Activity } from "../../../activity";
import { h, icon, tildify } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { collectionHash, openTool } from "../../../tool_homes";
import { button, copyChip, emojiTile, pill, sectionHead } from "../../../widgets";
import { plural } from "../../../words";
import { go } from "../words";
import { copyButton } from "./copy_button";
import { createOptions } from "./options";
import { nodeAddress, PROGRAM, tabAddress } from "./words";

const ABSENT_TEXT = "This copy of StackOps does not have this command. It is only there when StackOps runs from its source folder, so the line gives an error here.";

// The way back to the list, for a window too narrow to show the list and what is picked side by side (the stylesheet shows it only then).
const backToList = () => button({ label: "All commands", glyph: "back", small: true, onclick: () => go(tabAddress("browse")) });

function headOf(row: BrowseEntry) {
  return h(
    "header",
    { class: "stackops-commands-head" },
    emojiTile(row.node.icon || (row.isCommand ? "▫️" : "🗂️"), row.top.path, 52),
    h(
      "div",
      {},
      row.trail && h("span", { class: "overline", text: row.trail }),
      h("h3", { text: row.title }),
      h("div", { class: "stackops-commands-pills" }, pill(row.isCommand ? "Command" : "Collection"), row.isCommand && pill(row.page ? `On the ${row.page} page` : "In the Toolbox", row.page ? "accent" : ""), row.absent && pill("Not on this install", "warn")),
    ),
  );
}

// Where the command's code is. A path inside the source folder is only a real file when StackOps runs from one.
function codeOf(row: BrowseEntry, sourceFolder: string | null) {
  if (!row.file) return null;
  const whole = sourceFolder ? `${sourceFolder}/${row.file}` : row.file;
  return h(
    "section",
    {},
    sectionHead("Where its code is"),
    h("p", { class: "stackops-commands-code" }, copyChip(whole, sourceFolder ? tildify(whole, state.boot.home) : row.file), row.callable && h("span", { class: "dim", text: `in the function ${row.callable}` })),
    !sourceFolder && h("p", { class: "dim", text: "This copy of StackOps is installed as a package, so the path is where the file is in the source, not a file to open here." }),
  );
}

function commandCard(row: BrowseEntry, { tools, activity, sourceFolder }: { tools: AppContext["tools"]; activity: Activity; sourceFolder: string | null }) {
  const opens = button({ label: "Open it in the app", glyph: "arrow", tone: "primary", title: row.page ? `Shows it on the ${row.page} page` : "Opens it as the app offers it", onclick: () => openTool(tools, row.path) });
  opens.disabled = row.absent;
  return [
    headOf(row),
    h("p", { class: "stackops-commands-story", text: row.node.description.trim() || row.blurb }),
    row.absent && h("p", { class: "stackops-commands-absent" }, icon("alert", 15), h("span", { text: ABSENT_TEXT })),
    h("div", { class: "stackops-commands-open" }, opens),
    createOptions({ row, activity }),
    codeOf(row, sourceFolder),
  ];
}

function collectionCard(row: BrowseEntry, { sourceFolder }: { sourceFolder: string | null }) {
  const line = `${PROGRAM} ${row.path}`;
  const short = row.node.short_path && row.node.short_path !== row.path ? `${PROGRAM} ${row.node.short_path}` : "";
  const collections = row.children.filter((child) => !child.isCommand).length;
  return [
    headOf(row),
    h("p", { class: "stackops-commands-story", text: row.node.description.trim() || row.blurb }),
    row.absent && h("p", { class: "stackops-commands-absent" }, icon("alert", 15), h("span", { text: ABSENT_TEXT.replaceAll("command", "collection") })),
    h("div", { class: "stackops-commands-open" }, h("a", { class: "btn primary", href: collectionHash(row.node), title: "Shows the collection where the app keeps it: on its page, or at its place in the Toolbox" }, h("span", { text: "Open it in the app" }), icon("arrow", 16))),
    h(
      "section",
      {},
      sectionHead("The line to type"),
      h("div", { class: "stackops-commands-line" }, icon("terminal", 16), h("code", { class: "stackops-commands-line-text" }, h("b", { text: PROGRAM }), ` ${row.path}`), copyButton(() => line)),
      h("p", { class: "dim", text: "Typed by itself it lists what is inside. A command's name goes after it." }),
      short && h("div", { class: "stackops-commands-line-actions" }, h("span", { class: "stackops-commands-short" }, h("span", { text: "Short form" }), copyChip(short))),
    ),
    h(
      "section",
      {},
      sectionHead("Inside", h("span", { class: "count", text: `${plural(row.commands, "command")}${collections > 0 ? ` in ${plural(collections, "collection")}` : ""}` })),
      h(
        "ul",
        { class: "stackops-commands-inside" },
        row.children.map((child) =>
          h("li", {}, h("a", { href: nodeAddress(child.path) }, h("span", { text: child.node.icon || (child.isCommand ? "▫️" : "🗂️") }), h("strong", { text: child.title }), h("code", { text: child.node.name }), !child.isCommand && h("b", { text: child.commands.toLocaleString() }))),
        ),
      ),
    ),
    codeOf(row, sourceFolder),
  ];
}

// Nothing picked: how big the command line is, collection by collection, each bar a way in.
function overviewCard(model: BrowseModel) {
  const most = Math.max(...model.tops.map((row) => row.commands));
  return [
    h("header", { class: "stackops-commands-head plain" }, h("div", {}, h("h3", { text: "The command line at a glance" }), h("p", { class: "dim", text: "Pick a collection or a command to see what it does, its options and the line to type." }))),
    h(
      "ul",
      { class: "stackops-commands-sizes" },
      [...model.tops]
        .sort((left, right) => right.commands - left.commands)
        .map((row) =>
          h("li", {}, h("a", { href: nodeAddress(row.path), title: row.blurb }, h("span", { class: "stackops-commands-size-name" }, h("span", { text: row.node.icon || "🗂️" }), h("strong", { text: row.title })), h("span", { class: "stackops-commands-size-bar" }, h("i", { style: `--share:${row.commands / most}` })), h("b", { text: row.commands.toLocaleString() }))),
        ),
    ),
  ];
}

// What is picked in the list, beside it: a command with its line and options, a collection with what it holds, or the sizes when nothing is.
export function createDetail({ tools, activity }: { tools: AppContext["tools"]; activity: Activity }) {
  const element = h("aside", { class: "stackops-commands-detail" });
  let shown: string | null = null;
  return {
    element,
    // The card is made again only when another row is picked or the data changed, so a form being filled in is not thrown away by a repaint.
    show(row: BrowseEntry | null, model: BrowseModel, sourceFolder: string | null) {
      const key = `${row?.path ?? ""}|${model.totals.options}|${sourceFolder ?? ""}|${row?.absent ?? ""}`;
      if (key === shown) return;
      shown = key;
      const parts = !row ? overviewCard(model) : row.isCommand ? commandCard(row, { tools, activity, sourceFolder }) : collectionCard(row, { sourceFolder });
      element.replaceChildren(h("article", { class: "stackops-commands-card" }, row && h("div", { class: "stackops-commands-back" }, backToList()), parts));
      element.scrollTop = 0;
    },
  };
}
