import { Children } from "react";
import type { AppContext, Preset } from "./context";
import { type CommandNode, state } from "../../scripts/state";
import { icon, toast } from "../../scripts/dom";
import { button, emojiTile } from "./widgets";
import { blurbOf, titleOf } from "./words";

type EditTarget = { title: string; kind: string; path?: string };
type ViewHead = { title: string; lede: string; actions?: React.ReactNode[] };
const FILE_EDITORS: Record<string, string[]> = { script: ["devops", "scripts", "edit"], file: ["utils", "file", "edit"] };

// How a page offers Edit for a file the CLI knows how to check: the CLI's own edit command in the activity console. It creates a missing file and
// checks it when the editor closes, and pages refresh when the run ends. It needs the CLI's editor on the serving machine. The one exception is the
// file window in Agents › Health, which reads and saves a file as plain text through /api/file.
export function editFile(activity: AppContext["activity"], { title, kind, path }: EditTarget) {
  const editArguments =
    FILE_EDITORS[kind] && path ? [...FILE_EDITORS[kind], path] : ["devops", "config", "edit", kind, ...(path ? ["--custom-path", path] : [])];
  return activity
    .start({ title: `Edit ${title}`, emoji: "📝", arguments: editArguments, interactive: true, reveal: true, wide: true })
    .catch(error => toast(error.message));
}

export function editButton(activity: AppContext["activity"], target: EditTarget, { label = "Edit", small = false } = {}) {
  return button({
    label,
    glyph: "terminal",
    small,
    title: "Opens the file in a text editor inside the activity panel. It is checked when you close the editor.",
    onclick: () => editFile(activity, target),
  });
}

// Reading a page again, in its head: the icon alone, the same everywhere. What a head holds, in this order: the explainer when the page has
// one, Ask an agent, this, then the page's own main action. The command's raw form is not offered from a page.
export const refreshButton = (onclick: () => void) =>
  button({ glyph: "refresh", title: "Read this again", "aria-label": "Refresh", onclick });

// The way back from one of a page's views to the page itself, above that view's title. Every view draws it with this, so it is the same
// button everywhere.
export function backLink(href: string, label: string) {
  return (
    <a className="part-back" href={href} title={label === "Back" ? "Back to the page you came from" : "Back to " + label}>
      {icon("back", 18)}
      <span>{label}</span>
    </a>
  );
}

export function viewHead({ title, lede, actions }: ViewHead) {
  return (
    <header className="view-head">
      <div className="view-title">
        <h1>{title}</h1>
        <p>{lede}</p>
      </div>
      {actions && <div className="view-actions">{Children.toArray(actions)}</div>}
    </header>
  );
}

export function createView(head: ViewHead, ...content: React.ReactNode[]) {
  return (
    <section className="view">
      {viewHead(head)}
      {Children.toArray(content)}
    </section>
  );
}

export function toolButton(
  tools: AppContext["tools"],
  path: string,
  { label, glyph, tone, preset = {} }: { label?: string; glyph?: string; tone?: string; preset?: Preset } = {},
) {
  const node = state.nodes.get(path);
  return node && button({ label: label ?? titleOf(node), glyph, tone, title: blurbOf(node), onclick: () => tools.open(path, { preset }) });
}

const cardParts = (emoji: string, name: string, title: string, blurb: string) => (
  <>
    {emojiTile(emoji, name, 40)}
    <span className="tool-card-text">
      <strong>{title}</strong>
      <span>{blurb}</span>
    </span>
    {icon("arrow", 14)}
  </>
);

export function toolCard(tools: AppContext["tools"], node: CommandNode, label?: string) {
  return (
    <button key={node.path} className="tool-card lit" type="button" onClick={() => tools.open(node.path)}>
      {cardParts(node.icon || "✨", node.path, label ?? titleOf(node), blurbOf(node))}
    </button>
  );
}

export function linkCard({ href, emoji, name, title, blurb }: { href: string; emoji: string; name: string; title: string; blurb: string }) {
  return (
    <a key={href} className="tool-card lit" href={href}>
      {cardParts(emoji, name, title, blurb)}
    </a>
  );
}

export function toolGrid(tools: AppContext["tools"], paths: string[], extra?: React.ReactNode) {
  return (
    <div className="tool-grid">
      {paths.map(path => {
        const node = state.nodes.get(path);
        return node && toolCard(tools, node);
      })}
      {extra}
    </div>
  );
}
