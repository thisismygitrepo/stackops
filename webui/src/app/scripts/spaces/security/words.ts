import type { InstalledAppView, RunStatus, ScanOverviewRunSummary, ScanOverviewTargetView, Verdict } from "../../../../api/contracts";
import { formatDuration } from "../../../../scripts/dom";
import { plural, relativeTime } from "../../words";

export const SCANS_HASH = "#/security/scans";
export const TOOLS_HASH = "#/security/tools";
export const SCAN_COMMAND = ["devops", "security", "scan"];
export const STATUS_QUERY = ["devops", "security", "status", "--json"];
export const VIRUSTOTAL_FILE_ADDRESS = "https://www.virustotal.com/gui/file/";
export const VIRUSTOTAL_KEY_ADDRESS = "https://www.virustotal.com/gui/my-apikey";

// What each verdict of the scanner is called on the page, and its colour.
type Status = [label: string, tone: "good" | "warn" | "bad" | "accent" | ""];
export type Target = ScanOverviewTargetView & Partial<Pick<InstalledAppView, "changed_since">>;
export const VERDICTS: Record<Verdict, Status> = {
  flagged: ["Flagged", "bad"], review: ["Worth a look", "warn"], no_verdict: ["No verdict", "warn"], failed: ["Check failed", "bad"], pending: ["Waiting", ""],
  not_scanned: ["Not reached", ""], unchecked: ["Never checked", ""], clean: ["Clean", "good"],
};

// The order a list settles into: what needs attention first.
export const GROUPS = [
  ["flagged", "Flagged"], ["review", "Worth a look"], ["changed", "Changed since their check"], ["unknown", "Could not be checked"], ["waiting", "Still waiting"],
  ["skipped", "Not reached before the scan ended"], ["unchecked", "Never checked"], ["clean", "Clean"],
] as const;
type Group = typeof GROUPS[number][0];
const GROUP_OF: Record<Exclude<Verdict, "review" | "flagged" | "clean" | "unchecked">, Group> = { failed: "unknown", no_verdict: "unknown", pending: "waiting", not_scanned: "skipped" };

// A flag outranks a changed file; a changed file outranks any other answer, because that answer is about an earlier file.
export function groupOf({ verdict, changed_since }: Target): Group {
  if (verdict === "flagged" || verdict === "review") return verdict;
  if (changed_since) return "changed";
  return verdict === "clean" || verdict === "unchecked" ? verdict : GROUP_OF[verdict];
}
// What a scan would still tell something about: a file that changed, got no answer, or was never checked.
export const needsScan = (target: Target) => ["changed", "unknown", "unchecked"].includes(groupOf(target));

export const RUN_STATES: Record<RunStatus, Status> = {
  completed: ["Completed", "good"], completed_with_errors: ["Completed with problems", "warn"], failed: ["Failed", "bad"], interrupted: ["Interrupted", "warn"],
  empty: ["Nothing matched", ""], running: ["Not finished", "accent"],
};

// What a scan found, ahead of how it ended: a detection is the first thing its row says.
export function runFinding(run: ScanOverviewRunSummary): Status {
  const flagged = run.counts.flagged ?? 0;
  const review = run.counts.review ?? 0;
  if (flagged > 0) return [`${flagged} flagged`, "bad"];
  if (review > 0) return [`${review} worth a look`, "warn"];
  return run.status === "completed" && run.targets > 0 ? ["Clean", "good"] : RUN_STATES[run.status];
}

export function scopeTitle(run: ScanOverviewRunSummary) {
  if (run.scope === "all") return "Every installed app";
  if (run.scope === "path") return run.requested[0]?.split(/[\\/]/).at(-1) ?? "One file";
  return run.requested.length <= 3 ? run.requested.join(", ") : `${run.requested.slice(0, 3).join(", ")} and ${run.requested.length - 3} more`;
}

// Everything a scan can be found by: what it covered, the apps in it, its date, how it ended and what it found.
export function runWords(run: ScanOverviewRunSummary & { apps: string[] }) {
  const started = new Date(run.started_at);
  return `${scopeTitle(run)} ${run.apps.join(" ")} ${started.toLocaleDateString()} ${started.toLocaleDateString([], { month: "long" })} ${RUN_STATES[run.status][0]} ${runFinding(run)[0]}`.toLowerCase();
}

export function runTiming(run: ScanOverviewRunSummary) {
  const took = run.finished_at && formatDuration((Date.parse(run.finished_at) - Date.parse(run.started_at)) / 1000);
  return [`Started ${relativeTime(run.started_at)}`, took && `took ${took}`].filter(Boolean).join(" · ");
}

export function countsLine(counts: Partial<ScanOverviewRunSummary["counts"]>) {
  const unknown = (counts.failed ?? 0) + (counts.no_verdict ?? 0);
  const left = (counts.pending ?? 0) + (counts.not_scanned ?? 0);
  const parts = [
    counts.clean && `${counts.clean} clean`, counts.flagged && `${counts.flagged} flagged`, counts.review && `${counts.review} worth a look`,
    unknown && `${unknown} not checked`, left && `${left} not reached`,
  ];
  return parts.filter(Boolean).join(" · ") || "nothing to check";
}

export function enginesLine(target: ScanOverviewTargetView) {
  if (target.verdict_engines === 0) return target.verdict === "no_verdict" ? "No engine gave a verdict" : "";
  const engines = plural(target.verdict_engines, "engine");
  return target.flagged_engines > 0 ? `Flagged by ${target.flagged_engines} of ${engines}` : `None of ${engines} flagged it`;
}

// What went wrong, for a person: a sentence the view gives, with what the program itself said kept apart as the detail. A message that
// reads like a program's own failure (an exception's name, a traceback, a system error number) is never shown as the explanation.
const RAW_FAILURE = /\b\w+(Error|Exception)\b|Traceback|\[Errno|^\s*File "|returned non-zero|^It stopped with code/;
export function failureWords(error: string, plain: string) {
  const said = error.trim().replace(/^error:\s*/i, "");
  return !said || RAW_FAILURE.test(said) ? { text: plain, detail: said } : { text: said, detail: "" };
}
