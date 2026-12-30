import { Button } from "../../../controls";
import type { ProcessNode, ProcessModel, StopEntry } from "./model";
import { formatClock, icon } from "../../../../../scripts/dom";
import { button, glyphTile, iconButton } from "../../../widgets";
import { OUTCOMES, cpuText, memoryText, processCount } from "./words";

// What the last stop did, process by process: a banner above the list, and a line under each process that is still listed and did not stop.
// `onForce` is handed the processes to force, by key; it asks before doing anything.
export type Report = { force: boolean; at: number; entries: (StopEntry & { late: boolean })[] };
type Retry = { onForce(keys: string[]): void };
export function noteFor(entry: StopEntry, report: Report, onForce: Retry["onForce"]) {
  if (entry.outcome === "still_running") {
    return {
      tone: "warn",
      text: `${report.force ? "Forced to stop" : "Asked to quit"} at ${formatClock(report.at)} and still running.`,
      action: report.force ? null : { label: "Force stop", run: () => onForce([entry.key]) },
    };
  }
  if (entry.outcome === "not_allowed") return { tone: "bad", text: "The system did not let StackOps stop it.", action: null };
  if (entry.outcome === "failed") return { tone: "bad", text: `It could not be stopped. ${entry.error ?? ""}`.trim(), action: null };
  return null;
}

export function Outcome({ report, onForce, clear }: Retry & { report: Report; clear(): void }) {
  const { entries } = report;
  const stopped = entries.filter(entry => entry.outcome === "stopped");
  const lingering = entries.filter(entry => entry.outcome === "still_running");
  const settled = entries.every(entry => entry.outcome === "stopped" || entry.outcome === "already_gone");
  const one = entries.length === 1;
  const title = settled
    ? stopped.length > 0
      ? `Stopped ${stopped.length === 1 ? stopped[0].name : processCount(stopped.length)}`
      : `${one ? entries[0].name : "They"} had already ended`
    : stopped.length === 0
      ? "Nothing was stopped"
      : `Stopped ${stopped.length} of ${processCount(entries.length)}`;
  const them = lingering.length === 1 ? "it" : "them";
  const waiting =
    lingering.length === 0
      ? ""
      : report.force
        ? `${lingering.length === 1 ? "One" : lingering.length} did not end even when forced.`
        : `${one ? "It" : lingering.length === 1 ? "One" : lingering.length} did not quit when asked. Give ${them} a moment, or force ${them}.`;
  return (
    <section className={`procs-banner ${settled ? "good" : "warn"}`}>
      <span className={`task-mark ${settled ? "done" : "failed"}`}>{icon(settled ? "check" : "alert", 22)}</span>
      <div className="procs-banner-text">
        <h2>{title}</h2>
        {waiting && <p>{waiting}</p>}
        <ul className="procs-outcome">
          {entries.map(entry => (
            <li key={entry.key} className={OUTCOMES[entry.outcome].tone}>
              {icon(OUTCOMES[entry.outcome].tone === "good" || entry.outcome === "already_gone" ? "check" : "alert", 13)}
              <span>{`${entry.name}, ID ${entry.pid}`}</span>
              <b>{`${OUTCOMES[entry.outcome].text}${entry.late ? " a moment later" : ""}`}</b>
            </li>
          ))}
        </ul>
        <small className="dim">{`${report.force ? "Forced" : "Asked"} at ${formatClock(report.at)}`}</small>
      </div>
      {lingering.length > 0 &&
        !report.force &&
        button({
          label: lingering.length === 1 ? `Force stop ${lingering[0].name}` : `Force stop the ${lingering.length} still running`,
          glyph: "stop",
          small: true,
          onclick: () => onForce(lingering.map(entry => entry.key)),
        })}
      {iconButton("close", "Dismiss", () => clear())}
    </section>
  );
}

export function follow(report: Report | null, model: ProcessModel): Report | null {
  if (!report) return null;
  return {
    ...report,
    entries: report.entries.map(entry =>
      entry.outcome === "still_running" && (model.byKey.get(entry.key)?.status ?? "zombie") === "zombie"
        ? { ...entry, outcome: "stopped", late: true }
        : entry,
    ),
  };
}

export function Tray({
  processes,
  busy,
  onClear,
  onStop,
}: {
  processes: ProcessNode[];
  busy: boolean;
  onClear(): void;
  onStop(force: boolean): void;
}) {
  if (!processes.length) return null;
  const memory = processes.reduce((sum, item) => sum + (item.memory ?? 0), 0);
  const cpu = processes.reduce((sum, item) => sum + (item.cpu ?? 0), 0);
  return (
    <div className="tray procs-tray">
      {glyphTile("stop", 350, 38)}
      <div className="procs-tray-text">
        <strong>{busy ? "Stopping" : processCount(processes.length) + " selected"}</strong>
        <span>
          {busy
            ? "Waiting to see them go."
            : `${processes.length === 1 ? "It uses" : "Together they use"} ${memoryText(memory)} of memory and ${cpuText(cpu)} CPU.`}
        </span>
      </div>
      <span className="spacer" />
      <button type="button" className="btn ghost" onClick={onClear} disabled={busy}>
        Clear
      </button>
      <Button disabled={busy} title="End them at once, without a chance to save" onClick={() => onStop(true)}>
        Force stop
      </Button>
      <Button primary glyph="stop" disabled={busy} title="Ask them to quit, so they can save their work first" onClick={() => onStop(false)}>
        Stop
      </Button>
    </div>
  );
}
