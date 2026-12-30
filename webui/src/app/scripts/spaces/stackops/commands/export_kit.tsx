import { useState, useEffect, useRef, type ReactNode } from "react";
import type * as Wire from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import { icon, shellQuote, tildify } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { Combo } from "../../../combo";
import { confirmAction } from "../../../overlays";
import { button, copyChip, glyphTile } from "../../../widgets";

export interface ExportAccess extends Pick<AppContext, "activity" | "tools"> {
  programs: Wire.ExportPrograms;
}

export const short = (path: string) => tildify(path, state.boot.home);
export const lastName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
export const lineOf = (tokens: string[]) => tokens.map(shellQuote).join(" ");

// One export of a graph, as a card: what it makes, its few choices, its buttons and, under them, how the last try went. `id` is what a
// tool that opens the view names to bring its card into view.

export function useOutcome() {
  const [outcome, set] = useState<ReactNode>(null);
  function say(tone: "good" | "bad" | "busy" | null, title?: string, ...more: ReactNode[]) {
    set(
      tone && (
        <div className={"stackops-explore-outcome " + tone}>
          {icon(tone === "good" ? "check" : tone === "busy" ? "clock" : "alert", 16)}
          <div>
            <strong>{title}</strong>
            {more}
          </div>
        </div>
      ),
    );
  }
  return { outcome, say };
}
interface CardProps {
  id: string;
  glyph: string;
  hue: number;
  title: string;
  lede: string;
  off?: boolean;
  link?: string;
  children?: ReactNode;
  actions: ReactNode;
  notes?: ReactNode;
  outcome?: ReactNode;
}
export function ExportCard({ id, glyph, hue, title, lede, off, link, children, actions, notes, outcome }: CardProps) {
  return (
    <section className={"stackops-explore-card" + (off ? " off" : "")} data-card={id}>
      <header>
        {glyphTile(glyph, hue, 42)}
        <div>
          <h3>{title}</h3>
          <p>{lede}</p>
          {link && (
            <a className="link" href={link}>
              See it in the Chart tab first
            </a>
          )}
        </div>
      </header>
      <div className="stackops-explore-fields">{children}</div>
      <div className="stackops-explore-notes">{notes}</div>
      <div className="stackops-explore-actions">{actions}</div>
      <div className="stackops-explore-outcome-slot" role="status">
        {outcome}
      </div>
    </section>
  );
}
export function ExportGrid({ part, children }: { part: string; children: ReactNode }) {
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!part) return;
    const card = grid.current?.querySelector<HTMLElement>('[data-card="' + CSS.escape(part) + '"]');
    card?.scrollIntoView({ block: "center" });
    card?.classList.add("called");
    return () => card?.classList.remove("called");
  }, [part]);
  return (
    <div className="stackops-explore-cards" ref={grid}>
      {children}
    </div>
  );
}
export function choiceBox({
  label,
  options,
  value = "",
  onPick,
}: {
  label: string;
  options: readonly (readonly [string, string])[];
  value?: string;
  onPick(value: string): void;
}) {
  const usual = `Default: ${options[0][1]}`;
  const initial = options.find(([key]) => key === value)?.[1];
  return (
    <label className="field">
      <span className="field-label">
        <span>{label}</span>
      </span>
      <Combo
        label={label}
        readOnly
        placeholder={usual}
        value={value ? (initial ?? "") : ""}
        suggest={() => options.map(([key, text]) => ({ value: key, label: key === "" ? usual : text, fill: false }))}
        onPick={option => onPick(option.value)}
      />
    </label>
  );
}
export function switchRow({ label, hint, on, onToggle }: { label: string; hint: string; on: boolean; onToggle(on: boolean): void }) {
  const row = (
    <button className="field toggle-row" type="button" role="switch" aria-checked={on} onClick={() => onToggle(!on)}>
      <div>
        <div className="field-label">
          <span>{label}</span>
        </div>
        {hint && <p className="field-hint">{hint}</p>}
      </div>
      <i className="switch" />
    </button>
  );
  return row;
}

// How many levels of the graph an export takes: all of them unless one is picked. `deepest` is the level of the graph's deepest entry.
export function depthBox({ deepest, value = "", onPick }: { deepest: number; value?: string; onPick(value: string): void }) {
  const levels = Array.from(
    { length: Math.max(deepest - 1, 0) },
    (_, index: number) => [String(index + 1), index === 0 ? "The first level only" : `The first ${index + 1} levels`] as const,
  );
  return choiceBox({ label: "How deep", options: [["", "Every level"], ...levels], value, onPick });
}

// Asked before a file that is already there is written over. Resolves to whether to go on.
export function confirmReplace(target: { path: string; replaces: boolean }, what: string) {
  if (!target.replaces) return Promise.resolve(true);
  return confirmAction({
    title: `Replace ${lastName(target.path)}?`,
    body: `${short(target.path)} is there already. ${what} is written over it, and what it holds now is gone.`,
    confirm: "Replace it",
    tone: "danger",
  });
}

// The tool's own form, for the options a card leaves out.
export function allOptions(tools: AppContext["tools"], path: string) {
  return button({
    label: "All options",
    glyph: "sliders",
    tone: "ghost",
    small: true,
    title: "Opens the command's own form, with every option it has",
    onclick: () => tools.open(path, { plain: true }),
  });
}

// A line for a terminal, to copy. It is copied with whole paths and shown with the home folder shortened.
export const commandChip = (tokens: string[]) => copyChip(lineOf(tokens), tokens.map(short).join(" "));

// What a card says when the uv its command is started with is not there, with the line that installs it.
export function uvMissing(programs: Wire.ExportPrograms, what: string) {
  return (
    <p className="bad">
      <span>{`uv is not at ${short(programs.uv_path)}, where StackOps looks for it. ${what} This line in a terminal installs it there:`}</span>
      {copyChip(programs.uv_installer)}
    </p>
  );
}
