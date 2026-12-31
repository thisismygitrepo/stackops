import type * as W from "../../../../../api/contracts";
import { api, request } from "../../../../../scripts/state";
import { plural } from "../../../words";

export type CheckResult = Omit<W.CheckReport, "browser"> & {
  passed: boolean;
  browser: (W.BrowserPass & { ran: true }) | (W.BrowserSkipped & { ran: false });
};
type CheckState = { node: boolean; browser: boolean; browser_program: string; result: CheckResult | null; result_problem: string };
export type Problem = Pick<W.Finding, "kind" | "message"> & { places: string[] };

export const PATH = "devops self check-webui";
export const FILES_ONLY = "--static-only";

// Whether the programs the check needs are on this machine, and the result its last run left behind.
export const readState = (signal?: AbortSignal) => request<CheckState>("GET", "/api/stackops/check/state", undefined, signal);

// The checks started from this web UI, oldest first: `live` is one that has not ended, `ended` the newest that has. The server keeps its
// tasks, so a check started in another tab or before a reload is found too.
export async function readRuns(signal: AbortSignal) {
  const { runs } = await api.runs(signal);
  const checks: Record<"live" | "ended", W.RunSummary | null> = { live: null, ended: null };
  for (const run of runs) {
    if (run.arguments.slice(0, 3).join(" ") !== PATH) continue;
    const key = run.exit_code === null ? "live" : "ended";
    const previous = checks[key];
    if (!previous || previous.started_at <= run.started_at) checks[key] = run;
  }
  return checks;
}

// What went wrong, by the word the check gives it (`webui_check_model.py`).
export const KINDS: Record<W.FindingKind, string> = {
  tool: "A program is missing", syntax: "Does not parse", "missing-file": "File not found", "missing-export": "Name not exported", start: "Did not start",
  console: "Logged an error", exception: "Uncaught error", request: "Request failed", notice: "Did not load", placeholder: "Never finished loading",
  empty: "Stayed empty", slow: "Still loading",
};

// What to do about each, in a line.
export const REMEDIES: Record<W.FindingKind, string> = {
  tool: "Install the program, then check again.", syntax: "Fix the file, build the web UI again and check again.",
  "missing-file": "Fix the name, or build the web UI again so that the file is there.", "missing-export": "Fix the import or export the name, then build the web UI again.",
  start: "Look at what the check printed: Show what happened, in the Activity panel.", console: "Open the page and read the browser's console.",
  exception: "Open the page and read the browser's console.", request: "Open the page, then look at what the server printed for that request.",
  notice: "Open the page to read what it says did not load.", placeholder: "Open the page and see which part stays grey.",
  empty: "Open the page: it came up with nothing in it.", slow: "Open the page and see whether it finishes. A busy machine can cause this.",
};

// Where the addresses the check opened come from, in the order they are counted.
export const SOURCES: [W.AddressKind, string][] = [["page", "page"], ["view", "view"], ["collection", "Toolbox collection"], ["tool", "tool"], ["link", "linked view"]];

export const took = (seconds: number) => (seconds < 60 ? `${seconds.toFixed(1)} s` : `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`);

// Every problem of a result, the same one from several addresses as one entry with all of them: `{ kind, message, places }`.
export function problemsOf(result: CheckResult) {
  const found = [...result.static.findings];
  if (result.browser.ran) found.push(...result.browser.findings, ...result.browser.visits.flatMap(visit => visit.findings));
  const entries = new Map<string, Problem>();
  for (const { kind, message, where } of found) {
    const key = `${kind}\n${message}`;
    if (!entries.has(key)) entries.set(key, { kind, message, places: [] });
    entries.get(key)!.places.push(where);
  }
  return [...entries.values()];
}

// The result in a few words, for the view's card on the page and the head of the result.
export function verdictOf(result: CheckResult, count: number) {
  if (result.passed) return { text: result.browser.ran ? "Every page and view loaded" : "Every file reads well", tone: "good" };
  return count > 0 ? { text: `${plural(count, "problem")} found`, tone: "bad" } : { text: "The pages were not opened", tone: "warn" };
}
