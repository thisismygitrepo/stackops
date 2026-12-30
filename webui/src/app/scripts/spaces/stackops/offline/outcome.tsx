import type { ReactNode } from "react";
import { icon } from "../../../../../scripts/dom";
import type * as Wire from "../../../../../api/contracts";
import { button } from "../../../widgets";
import { installerFacts, nextStep } from "./facts";

export type OfflineRun = {
  id: Wire.RunSummary["id"];
  words: { doing: string; did: string; failed: string; stopped: string };
} & (
  | { phase: "running" }
  | {
      phase: "done";
      exitCode: Wire.RunSummary["exit_code"];
      stopped: boolean;
      installer: Wire.InstallerView | null;
      notes: { tone: string; text: string }[];
    }
);

// What a download or a build came to, shown over its form: running, done with the receipt, stopped, or ended with a problem. `run` holds
// the task (`id`, `phase`, `exitCode`, `stopped`), the words for it (`words`: `doing`, `did`, `failed`, `stopped`), the installer it left behind when there is
// one, and `notes`: further lines, each `{ tone, text }`.
export function outcomeBanner({ run, onReveal, onDismiss }: { run: OfflineRun | null; onReveal(id: string): void; onDismiss(): void }) {
  if (!run) return null;
  const show = button({
    label: "Show the task",
    glyph: "terminal",
    small: true,
    title: "The command's own output, in the Activity panel",
    onclick: () => onReveal(run.id),
  });
  const dismiss = button({ label: "Dismiss", small: true, tone: "ghost", onclick: onDismiss });
  const banner = (tone: string, glyph: ReactNode, title: string, ...content: ReactNode[]) => (
    <div className={`stackops-offline-outcome ${tone}`}>
      <header>
        <span className="stackops-offline-outcome-glyph">{glyph}</span>
        <strong>{title}</strong>
        <span className="spacer" />
        {show}
        {run.phase === "done" && dismiss}
      </header>
      {content}
    </div>
  );
  const notes = (run.phase === "done" ? run.notes : []).map(note => (
    <p key={note.text} className={`stackops-offline-note ${note.tone}`}>
      {icon(note.tone === "" ? "info" : "alert", 14)}
      <span>{note.text}</span>
    </p>
  ));
  if (run.phase === "running")
    return banner(
      "",
      <i className="ring" />,
      run.words.doing,
      <p className="stackops-offline-note">
        {icon("info", 14)}
        <span>This card shows what was written once the task ends. The task keeps going if you leave the page.</span>
      </p>,
    );
  if (run.stopped)
    return banner(
      "warn",
      icon("stop", 18),
      run.words.stopped,
      <p className="stackops-offline-note warn">
        {icon("alert", 14)}
        <span>The task was stopped before it finished, so what it wrote may be incomplete.</span>
      </p>,
      ...notes,
    );
  if (run.exitCode !== 0)
    return banner(
      "bad",
      icon("alert", 18),
      run.words.failed,
      <p className="stackops-offline-note bad">
        {icon("alert", 14)}
        <span>The task ended with a problem. Its output says what went wrong.</span>
      </p>,
      ...notes,
    );
  if (!run.installer)
    return banner(
      "warn",
      icon("alert", 18),
      "The installer is not where it was expected",
      <p className="stackops-offline-note warn">
        {icon("alert", 14)}
        <span>The task ended well, but the installer was not found where it was expected. Its output says where it went.</span>
      </p>,
      ...notes,
    );
  return banner(
    "good",
    icon("check", 18),
    run.words.did,
    installerFacts(run.installer),
    ...notes,
    <p className="stackops-offline-next">
      {icon("arrow", 14)}
      <span>{nextStep(run.installer)}</span>
    </p>,
  );
}
