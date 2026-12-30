import { useEffect, useState } from "react";
import { icon, tildify } from "../../../../scripts/dom";
import type { AppContext, Preset } from "../../context";
import type { Activity } from "../../activity";
import { on, state } from "../../../../scripts/state";
import { toolButton } from "../../space_kit";
import { emojiTile, sectionHead, stat } from "../../widgets";
import { titleOf } from "../../words";

export type WorkbenchArea = {
  context: AppContext;
  ask: React.ReactNode;
  setStatus(text: string, tone: string): void;
  failStatus(): void;
};
export type Action = { path: string; title?: string; blurb: string; preset?: Preset; caution?: string };
type StateCard = {
  tone?: string;
  glyph: string;
  title: string;
  body: string;
  children?: React.ReactNode | React.ReactNode[];
  actions?: React.ReactNode[];
};
type StatTile = Parameters<typeof stat>[0] & { value: number; note: string };

const INSTALL_TOOL = "devops software install";
const SAVED_PROFILES_FOLDER = "browsers-profiles";
const START_SETTLE_MILLISECONDS = 3000;

export const isRunning = (activity: Activity, path: string) =>
  activity.runs().some(run => run.exit_code === null && run.arguments.join(" ").startsWith(path));

// A tool that keeps serving (desktop control, a model server) never ends, so the refresh signal that follows a finished run never comes for it.
// The panel that says whether it is up therefore looks again a few seconds after a run of that tool starts, on show or not.
// A design choice: one look and no polling. A tool slower to come up than that still reads as off until the refresh button is pressed.
export function useReloadAfterStart(activity: Activity, path: string, { reload }: { reload: () => void }) {
  useEffect(() => {
    let alive = false;
    let timer: number | undefined;
    const remove = on("runs", () => {
      const now = isRunning(activity, path);
      if (now && !alive) {
        clearTimeout(timer);
        timer = window.setTimeout(reload, START_SETTLE_MILLISECONDS);
      }
      alive = now;
    });
    return () => {
      remove();
      clearTimeout(timer);
    };
  }, [activity, path, reload]);
}

// `ask` is the area's "Ask an agent" button, which stands first.
export function areaHead({ title, lede, actions = [], ask }: { title: string; lede: string; actions?: React.ReactNode[]; ask: React.ReactNode }) {
  return (
    <header className="wb-head">
      <div className="wb-head-text">
        <h2>{title}</h2>
        <p>{lede}</p>
      </div>
      <div className="view-actions">
        {ask}
        {actions}
      </div>
    </header>
  );
}

// A tool card with its own plain wording and starting values. `caution` marks tools that delete things: they still only open the sheet.
function actionCard(tools: AppContext["tools"], { path, title, blurb, preset = {}, caution = "" }: Action) {
  const node = state.nodes.get(path);
  return (
    node && (
      <button className="tool-card lit" type="button" onClick={() => tools.open(path, { preset })}>
        {emojiTile(node.icon || "✨", path, 40)}
        <span className="tool-card-text">
          <strong>{title ?? titleOf(node)}</strong>
          <span>{blurb}</span>
          {caution && (
            <em>
              {icon("alert", 12)}
              {caution}
            </em>
          )}
        </span>
        {icon("arrow", 14)}
      </button>
    )
  );
}

export function actionBlock(tools: AppContext["tools"], title: string, items: Action[]) {
  return (
    <section className="block">
      {sectionHead(title)}
      <div className="tool-grid">{items.map(item => actionCard(tools, item))}</div>
    </section>
  );
}

export function installButton(tools: AppContext["tools"], name: string, label: string) {
  return toolButton(tools, INSTALL_TOOL, { label, glyph: "download", tone: "primary", preset: { which: name } });
}

// One thing that is on, off or in trouble: a toned badge, what that means, and what to do about it.
export function stateCard({ tone = "", glyph, title, body, children = [], actions = [] }: StateCard) {
  return (
    <div className={`wb-state ${tone}`}>
      <span className="wb-state-glyph">{icon(glyph, 22)}</span>
      <div className="wb-state-text">
        <h3>{title}</h3>
        {body && <p>{body}</p>}
        {children}
      </div>
      {actions.length > 0 && <div className="wb-state-actions">{actions}</div>}
    </div>
  );
}

// A path that wraps at its slashes instead of in the middle of a name, and still copies as plain text.
export function pathText(path: string) {
  const parts = tildify(path, state.boot.home).split("/");
  return (
    <code className="path wb-path" title={path}>
      {parts.flatMap((part, index: number) => (index < parts.length - 1 ? [`${part}/`, <wbr />] : [part]))}
    </code>
  );
}

// The top of a .wb-card: a tile, a name with one dim line under it, and a pill where the card has a state.
export function cardHead(tile: React.ReactNode, title: string, sub: string, pill?: React.ReactNode) {
  return (
    <header>
      {tile}
      <div>
        <h3>{title}</h3>
        <span className="dim">{sub}</span>
      </div>
      {pill}
    </header>
  );
}

// The name of a profile saved for agents: the last part of a path inside the saved-profiles folder. Any other profile has none.
export function savedProfileName(path: string) {
  const parts = path.split(/[\\/]/);
  return parts.includes(SAVED_PROFILES_FOLDER) ? parts.at(-1) : null;
}

export function statusPill(label: string, tone: string, glyph: string | null) {
  return (
    <span className={`pill ${tone}`}>
      {glyph && icon(glyph, 12)}
      <span>{label}</span>
    </span>
  );
}

// A row of figures, each { glyph, hue, label, value, note }. They count up once the row is on the page.
export function statRow(tiles: StatTile[]) {
  return <div className="stats">{tiles.map(stat)}</div>;
}

// The first rows in view, the rest behind "and N more".
export function previewList<T>(rows: readonly T[], limit: number, line: (row: T) => React.ReactNode) {
  const first = <ul>{rows.slice(0, limit).map(line)}</ul>;
  if (rows.length <= limit) return [first];
  return [first, <More key="more" title={"and " + (rows.length - limit) + " more"} build={() => <ul>{rows.slice(limit).map(line)}</ul>} />];
}

export function More({ title, build }: { title: React.ReactNode; build: () => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details className={typeof title === "string" ? "wb-more" : "fold"} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>{title}</summary>
      {open && build()}
    </details>
  );
}

// Rows of name, bar and figure on one shared scale, longest first.
export function barList(rows: { label: string; value: number }[]) {
  const top = Math.max(...rows.map(row => row.value), 1);
  return (
    <ul className="wb-bars">
      {rows.map((row, index: number) => (
        <li title={`${row.label}: ${row.value.toLocaleString()}`}>
          <span className="wb-bar-name">{row.label}</span>
          <span className="wb-bar-track">
            <i style={{ "--share": row.value / top, "--i": index } as React.CSSProperties} />
          </span>
          <span className="wb-bar-value num">{row.value.toLocaleString()}</span>
        </li>
      ))}
    </ul>
  );
}

export function tally<T>(items: T[], keyOf: (item: T) => string) {
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = keyOf(item);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([label, value]) => ({ label, value })).sort((first, second) => second.value - first.value);
}
