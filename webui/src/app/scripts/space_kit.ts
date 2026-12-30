import type { AppContext, Preset } from "./context";
import type { CommandNode } from "../../scripts/state";
import { type DomChild, h, icon, toast } from "../../scripts/dom";
import { state } from "../../scripts/state";
import { button, emojiTile } from "./widgets";
import { blurbOf, titleOf } from "./words";

type EditTarget = { title: string; kind: string; path?: string };
type ViewHead = { title: string; lede: string; actions?: DomChild[] };
const FILE_EDITORS: Record<string, string[]> = { script: ["devops", "scripts", "edit"], file: ["utils", "file", "edit"] };

// How a page offers Edit for a file the CLI knows how to check: the CLI's own edit command in the activity console. It creates a missing file and
// checks it when the editor closes, and pages refresh when the run ends. It needs the CLI's editor on the serving machine. The one exception is the
// file window in Agents › Health, which reads and saves a file as plain text through /api/file.
export function editFile(activity: AppContext["activity"], { title, kind, path }: EditTarget) {
  const editArguments = FILE_EDITORS[kind] && path ? [...FILE_EDITORS[kind], path] : ["devops", "config", "edit", kind, ...(path ? ["--custom-path", path] : [])];
  return activity.start({ title: `Edit ${title}`, emoji: "📝", arguments: editArguments, interactive: true, reveal: true, wide: true }).catch((error) => toast(error.message));
}

export function editButton(activity: AppContext["activity"], target: EditTarget, { label = "Edit", small = false } = {}) {
  return button({ label, glyph: "terminal", small, title: "Opens the file in a text editor inside the activity panel. It is checked when you close the editor.", onclick: () => editFile(activity, target) });
}

// The way back from one of a page's views to the page itself, above that view's title. Every view draws it with this, so it is the same
// button everywhere.
export function backLink(href: string, label: string) {
  return aimBackLink(h("a", { class: "part-back" }, icon("back", 18), h("span")), href, label);
}

// For a view that is reached from more than one place: where its link leads is set again on each arrival. "Back" is the label for a place
// that has no name of its own.
export function aimBackLink(link: HTMLAnchorElement, href: string, label: string) {
  link.href = href;
  link.lastElementChild!.textContent = label;
  link.title = label === "Back" ? "Back to the page you came from" : `Back to ${label}`;
  return link;
}

export function viewHead({ title, lede, actions }: ViewHead) {
  return h("header", { class: "view-head" }, h("div", { class: "view-title" }, h("h1", { text: title }), h("p", { text: lede })), actions && h("div", { class: "view-actions" }, actions));
}

export function createView({ title, lede, actions = [] }: ViewHead, ...content: (DomChild | DomChild[])[]) {
  return h("section", { class: "view", hidden: true }, viewHead({ title, lede, actions }), ...content);
}


export function toolButton(tools: AppContext["tools"], path: string, { label, glyph, tone, preset = {} }: {label?: string; glyph?: string; tone?: string; preset?: Preset} = {}) {
  const node = state.nodes.get(path);
  return node && button({ label: label ?? titleOf(node), glyph, tone, title: blurbOf(node), onclick: () => tools.open(path, { preset }) });
}

const cardParts = (emoji: string, name: string, title: string, blurb: string) => [emojiTile(emoji, name, 40), h("span", { class: "tool-card-text" }, h("strong", { text: title }), h("span", { text: blurb })), icon("arrow", 14)];

export function toolCard(tools: AppContext["tools"], node: CommandNode, label?: string) {
  return h("button", { class: "tool-card lit", type: "button", onclick: () => tools.open(node.path) }, cardParts(node.icon || "✨", node.path, label ?? titleOf(node), blurbOf(node)));
}

// The same card for somewhere to go instead of a tool to open. `name` only picks the tile's colour.
export function linkCard({ href, emoji, name, title, blurb }: {href: string; emoji: string; name: string; title: string; blurb: string}) {
  return h("a", { class: "tool-card lit", href }, cardParts(emoji, name, title, blurb));
}

export function toolGrid(tools: AppContext["tools"], paths: string[]) {
  return h("div", { class: "tool-grid" }, paths.filter((path) => state.nodes.has(path)).map((path) => toolCard(tools, state.nodes.get(path)!)));
}
