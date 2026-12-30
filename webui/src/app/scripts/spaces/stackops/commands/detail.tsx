import type { BrowseModel, BrowseEntry } from "./model";
import type { AppContext } from "../../../context";
import type { Activity } from "../../../activity";
import { icon, tildify } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { collectionHash, openTool } from "../../../tool_homes";
import { button, copyChip, emojiTile, pill, sectionHead } from "../../../widgets";
import { plural } from "../../../words";
import { go } from "../words";
import { CopyButton } from "./copy_button";
import { Options } from "./options";
import { nodeAddress, PROGRAM, tabAddress } from "./words";

const ABSENT_TEXT =
  "This copy of StackOps does not have this command. It is only there when StackOps runs from its source folder, so the line gives an error here.";

// The way back to the list, for a window too narrow to show the list and what is picked side by side (the stylesheet shows it only then).
const backToList = () => button({ label: "All commands", glyph: "back", small: true, onclick: () => go(tabAddress("browse")) });

function headOf(row: BrowseEntry) {
  return (
    <header className="stackops-commands-head">
      {emojiTile(row.node.icon || (row.isCommand ? "▫️" : "🗂️"), row.top.path, 52)}
      <div>
        {row.trail && <span className="overline">{row.trail}</span>}
        <h3>{row.title}</h3>
        <div className="stackops-commands-pills">
          {pill(row.isCommand ? "Command" : "Collection")}
          {row.isCommand && pill(row.page ? `On the ${row.page} page` : "In the Toolbox", row.page ? "accent" : "")}
          {row.absent && pill("Not on this install", "warn")}
        </div>
      </div>
    </header>
  );
}

// Where the command's code is. A path inside the source folder is only a real file when StackOps runs from one.
function codeOf(row: BrowseEntry, sourceFolder: string | null) {
  if (!row.file) return null;
  const whole = sourceFolder ? `${sourceFolder}/${row.file}` : row.file;
  return (
    <section>
      {sectionHead("Where its code is")}
      <p className="stackops-commands-code">
        {copyChip(whole, sourceFolder ? tildify(whole, state.boot.home) : row.file)}
        {row.callable && <span className="dim">{`in the function ${row.callable}`}</span>}
      </p>
      {!sourceFolder && (
        <p className="dim">
          This copy of StackOps is installed as a package, so the path is where the file is in the source, not a file to open here.
        </p>
      )}
    </section>
  );
}

function commandCard(
  row: BrowseEntry,
  { tools, activity, sourceFolder }: { tools: AppContext["tools"]; activity: Activity; sourceFolder: string | null },
) {
  const opens = button({
    disabled: row.absent,
    label: "Open it in the app",
    glyph: "arrow",
    tone: "primary",
    title: row.page ? `Shows it on the ${row.page} page` : "Opens it as the app offers it",
    onclick: () => openTool(tools, row.path),
  });

  return [
    headOf(row),
    <p className="stackops-commands-story">{row.node.description.trim() || row.blurb}</p>,
    row.absent && (
      <p className="stackops-commands-absent">
        {icon("alert", 15)}
        <span>{ABSENT_TEXT}</span>
      </p>
    ),
    <div className="stackops-commands-open">{opens}</div>,
    <Options row={row} activity={activity} />,
    codeOf(row, sourceFolder),
  ];
}

function collectionCard(row: BrowseEntry, { sourceFolder }: { sourceFolder: string | null }) {
  const line = `${PROGRAM} ${row.path}`;
  const short = row.node.short_path && row.node.short_path !== row.path ? `${PROGRAM} ${row.node.short_path}` : "";
  const collections = row.children.filter(child => !child.isCommand).length;
  return [
    headOf(row),
    <p className="stackops-commands-story">{row.node.description.trim() || row.blurb}</p>,
    row.absent && (
      <p className="stackops-commands-absent">
        {icon("alert", 15)}
        <span>{ABSENT_TEXT.replaceAll("command", "collection")}</span>
      </p>
    ),
    <div className="stackops-commands-open">
      <a
        className="btn primary"
        href={collectionHash(row.node)}
        title="Shows the collection where the app keeps it: on its page, or at its place in the Toolbox"
      >
        <span>Open it in the app</span>
        {icon("arrow", 16)}
      </a>
    </div>,
    <section>
      {sectionHead("The line to type")}
      <div className="stackops-commands-line">
        {icon("terminal", 16)}
        <code className="stackops-commands-line-text">
          <b>{PROGRAM}</b>
          {` ${row.path}`}
        </code>
        {<CopyButton text={line} />}
      </div>
      <p className="dim">Typed by itself it lists what is inside. A command's name goes after it.</p>
      {short && (
        <div className="stackops-commands-line-actions">
          <span className="stackops-commands-short">
            <span>Short form</span>
            {copyChip(short)}
          </span>
        </div>
      )}
    </section>,
    <section>
      {sectionHead(
        "Inside",
        <span className="count">{`${plural(row.commands, "command")}${collections > 0 ? ` in ${plural(collections, "collection")}` : ""}`}</span>,
      )}
      <ul className="stackops-commands-inside">
        {row.children.map(child => (
          <li>
            <a href={nodeAddress(child.path)}>
              <span>{child.node.icon || (child.isCommand ? "▫️" : "🗂️")}</span>
              <strong>{child.title}</strong>
              <code>{child.node.name}</code>
              {!child.isCommand && <b>{child.commands.toLocaleString()}</b>}
            </a>
          </li>
        ))}
      </ul>
    </section>,
    codeOf(row, sourceFolder),
  ];
}

// Nothing picked: how big the command line is, collection by collection, each bar a way in.
function overviewCard(model: BrowseModel) {
  const most = Math.max(...model.tops.map(row => row.commands));
  return [
    <header className="stackops-commands-head plain">
      <div>
        <h3>The command line at a glance</h3>
        <p className="dim">Pick a collection or a command to see what it does, its options and the line to type.</p>
      </div>
    </header>,
    <ul className="stackops-commands-sizes">
      {[...model.tops]
        .sort((left, right) => right.commands - left.commands)
        .map(row => (
          <li>
            <a href={nodeAddress(row.path)} title={row.blurb}>
              <span className="stackops-commands-size-name">
                <span>{row.node.icon || "🗂️"}</span>
                <strong>{row.title}</strong>
              </span>
              <span className="stackops-commands-size-bar">
                <i style={{ "--share": row.commands / most } as React.CSSProperties} />
              </span>
              <b>{row.commands.toLocaleString()}</b>
            </a>
          </li>
        ))}
    </ul>,
  ];
}

// What is picked in the list, beside it: a command with its line and options, a collection with what it holds, or the sizes when nothing is.
export function Detail({
  row,
  model,
  sourceFolder,
  tools,
  activity,
}: Pick<AppContext, "tools" | "activity"> & { row?: BrowseEntry; model: BrowseModel; sourceFolder: string | null }) {
  const parts = !row
    ? overviewCard(model)
    : row.isCommand
      ? commandCard(row, { tools, activity, sourceFolder })
      : collectionCard(row, { sourceFolder });
  return (
    <aside key={row?.path} className="stackops-commands-detail">
      <article className="stackops-commands-card">
        {row && <div className="stackops-commands-back">{backToList()}</div>}
        {parts}
      </article>
    </aside>
  );
}
