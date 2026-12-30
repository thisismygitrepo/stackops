import { Children, type ReactNode } from "react";
import { icon } from "../../../../../scripts/dom";
import type * as Wire from "../../../../../api/contracts";
import { backLink } from "../../../space_kit";
import { button, pill } from "../../../widgets";
import { TUNNELS_HASH, TUNNELS_TITLE, standingOf } from "./words";
import { olderServer } from "../../../server_restart";
import { HttpError } from "../../../../../scripts/state";

export type UpkeepRun = { phase: "running" | "done" | "stopped" | "failed"; id: string };

// What both upkeep pages open with. They are reached from the tunnels page, so that is where their way back leads.
export function upkeepHead({ title, lede, actions }: { title: string; lede: string; actions: ReactNode }) {
  return (
    <header className="view-head">
      <div className="view-title">
        {backLink(TUNNELS_HASH, TUNNELS_TITLE)}
        <h1>{title}</h1>
        <p>{lede}</p>
      </div>
      <div className="view-actions">{Children.toArray(actions)}</div>
    </header>
  );
}

export function tick({
  checked,
  disabled = false,
  label,
  name = "",
  onchange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  name?: string;
  onchange: (on: boolean) => void;
}) {
  return (
    <input
      className="network-upkeep-check"
      type="checkbox"
      aria-label={label}
      data-name={name}
      checked={checked}
      disabled={disabled}
      onChange={e => onchange(e.target.checked)}
    />
  );
}

// The cloudflared a machine runs, coloured by how it stands against the newest release.
export function versionPill(version: string, newest: string) {
  const standing = standingOf(version, newest);
  return pill(
    `cloudflared ${version}${standing === "outdated" ? ", update due" : standing === "current" ? ", newest" : ""}`,
    standing === "outdated" ? "warn" : standing === "current" ? "good" : "",
  );
}

// What a failed question to the server is shown as. A server that was started before these routes existed does not know them, and only
// a restart brings them in.
export const sayOf = (error: Error) =>
  error instanceof HttpError && (error.status === 404 || error.status === 405) && !error.payload?.error ? olderServer() : error.message;

// A control under its name, with a line of help. Not a `<label>`, unlike `field`: a path box holds a button of its own.
export const group = (name: string, control: ReactNode, hint?: string) => (
  <div className="field">
    <span className="field-label">
      <span>{name}</span>
    </span>
    {control}
    {hint && <span className="field-hint">{hint}</span>}
  </div>
);

// How a finished run ended, from its summary.
export const phaseOf = (summary: Wire.RunSummary) => (summary.exit_code === 0 ? "done" : summary.stopped ? "stopped" : "failed");

// What became of the run a page started, above its content: it stays after the Activity panel is put away. `words` holds one sentence
// for each phase ("running", "done", "failed", "stopped"), and `extra` a button that belongs to the outcome.
export function runBanner({
  run,
  words,
  onReveal,
  onDismiss,
  extra,
}: {
  run: UpkeepRun | null;
  words: Record<UpkeepRun["phase"], string>;
  onReveal: () => void;
  onDismiss: () => void;
  extra?: ReactNode;
}) {
  if (run === null) return null;
  return (
    <div className={`network-upkeep-banner ${run.phase}`} role="status">
      {run.phase === "running" ? <i className="ring" /> : icon(run.phase === "done" ? "check" : "alert", 18)}
      <span>{words[run.phase]}</span>
      {run.phase === "done" && extra}
      {button({ label: "Show the task", glyph: "terminal", small: true, onclick: onReveal })}
      {run.phase !== "running" && button({ label: "Dismiss", small: true, tone: "ghost", onclick: onDismiss })}
    </div>
  );
}
