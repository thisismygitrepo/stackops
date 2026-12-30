import { type DomChild, h, icon } from "../../../../../scripts/dom";
import type * as Wire from "../../../../../api/contracts";
import { button } from "../../../widgets";
import { installerFacts, nextStep } from "./facts";

export type OfflineRun = {
  id: Wire.RunSummary["id"];
  words: { doing: string; did: string; failed: string; stopped: string };
} & (
  | { phase: "running" }
  | { phase: "done"; exitCode: Wire.RunSummary["exit_code"]; stopped: boolean; installer: Wire.InstallerView | null; notes: { tone: string; text: string }[] }
);

// What a download or a build came to, shown over its form: running, done with the receipt, stopped, or ended with a problem. `run` holds
// the task (`id`, `phase`, `exitCode`, `stopped`), the words for it (`words`: `doing`, `did`, `failed`, `stopped`), the installer it left behind when there is
// one, and `notes`: further lines, each `{ tone, text }`.
export function outcomeBanner({ run, onReveal, onDismiss }: { run: OfflineRun | null; onReveal(id: string): void; onDismiss(): void }) {
  if (!run) return null;
  const show = button({ label: "Show the task", glyph: "terminal", small: true, title: "The command's own output, in the Activity panel", onclick: () => onReveal(run.id) });
  const dismiss = button({ label: "Dismiss", small: true, tone: "ghost", onclick: onDismiss });
  const banner = (tone: string, glyph: Node, title: string, ...content: DomChild[]) =>
    h("div", { class: `stackops-offline-outcome ${tone}` }, h("header", {}, h("span", { class: "stackops-offline-outcome-glyph" }, glyph), h("strong", { text: title }), h("span", { class: "spacer" }), show, run.phase === "done" && dismiss), ...content);
  const notes = (run.phase === "done" ? run.notes : []).map((note) => h("p", { class: `stackops-offline-note ${note.tone}` }, icon(note.tone === "" ? "info" : "alert", 14), h("span", { text: note.text })));
  if (run.phase === "running") return banner("", h("i", { class: "ring" }), run.words.doing, h("p", { class: "stackops-offline-note" }, icon("info", 14), h("span", { text: "This card shows what was written once the task ends. The task keeps going if you leave the page." })));
  if (run.stopped) return banner("warn", icon("stop", 18), run.words.stopped, h("p", { class: "stackops-offline-note warn" }, icon("alert", 14), h("span", { text: "The task was stopped before it finished, so what it wrote may be incomplete." })), ...notes);
  if (run.exitCode !== 0) return banner("bad", icon("alert", 18), run.words.failed, h("p", { class: "stackops-offline-note bad" }, icon("alert", 14), h("span", { text: "The task ended with a problem. Its output says what went wrong." })), ...notes);
  if (!run.installer) return banner("warn", icon("alert", 18), "The installer is not where it was expected", h("p", { class: "stackops-offline-note warn" }, icon("alert", 14), h("span", { text: "The task ended well, but the installer was not found where it was expected. Its output says where it went." })), ...notes);
  return banner("good", icon("check", 18), run.words.did, installerFacts(run.installer), ...notes, h("p", { class: "stackops-offline-next" }, icon("arrow", 14), h("span", { text: nextStep(run.installer) })));
}
