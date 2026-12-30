import type { InstalledAppView, RunStatus, ScanOverviewRunSummary, ScanOverviewTargetView, Verdict } from "../../../../api/contracts";
import { formatDuration } from "../../../../scripts/dom";
import { plural, relativeTime } from "../../words";

export const SCANS_HASH = "#/security/scans";
export const SCAN_COMMAND = ["devops", "security", "scan"];
export const STATUS_QUERY = ["devops", "security", "status", "--json"];
export const VIRUSTOTAL_FILE_ADDRESS = "https://www.virustotal.com/gui/file/";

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
export const needsScan = (target: Target) => ["changed", "unknown", "unchecked"].includes(groupOf(target));

export const RUN_STATES: Record<RunStatus, Status> = {
  completed: ["Completed", "good"], completed_with_errors: ["Completed with problems", "warn"], failed: ["Failed", "bad"], interrupted: ["Interrupted", "warn"],
  empty: ["Nothing matched", ""], running: ["Unfinished", "accent"],
};

export function scopeTitle(run: ScanOverviewRunSummary) {
  if (run.scope === "all") return "Every installed app";
  if (run.scope === "path") return run.requested[0]?.split(/[\\/]/).at(-1) ?? "One file";
  return run.requested.length <= 3 ? run.requested.join(", ") : `${run.requested.slice(0, 3).join(", ")} and ${run.requested.length - 3} more`;
}

export function runTiming(run: ScanOverviewRunSummary) {
  const took = run.finished_at && formatDuration((Date.parse(run.finished_at) - Date.parse(run.started_at)) / 1000);
  return [`Started ${relativeTime(run.started_at)}`, took && `took ${took}`].filter(Boolean).join(" · ");
}

export function countsLine(counts: Partial<ScanOverviewRunSummary["counts"]>) {
  const flagged = (counts.flagged ?? 0) + (counts.review ?? 0);
  const unknown = (counts.failed ?? 0) + (counts.no_verdict ?? 0);
  const left = (counts.pending ?? 0) + (counts.not_scanned ?? 0);
  return [counts.clean && `${counts.clean} clean`, flagged && `${flagged} flagged`, unknown && `${unknown} not checked`, left && `${left} not reached`].filter(Boolean).join(" · ") || "nothing to check";
}

export const enginesLine = (target: ScanOverviewTargetView) =>
  target.verdict_engines > 0 ? `${target.flagged_engines} of ${plural(target.verdict_engines, "engine")}` : target.verdict === "no_verdict" ? "no engine gave a verdict" : "";
