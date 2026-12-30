import { api, request } from "../../../../../scripts/state";
import { plural } from "../../../words";

export const PATH = "devops self check-webui";
export const FILES_ONLY = "--static-only";

// Whether the programs the check needs are on this machine, and the result its last run left behind.
export const readState = () => request("GET", "/api/stackops/check/state");

// The checks started from this web UI, oldest first: `live` is one that has not ended, `ended` the newest that has. The server keeps its
// tasks, so a check started in another tab or before a reload is found too.
export async function readRuns() {
  const { runs } = await api.runs();
  const checks = runs.filter((run) => run.arguments.slice(0, 3).join(" ") === PATH).sort((one, other) => one.started_at - other.started_at);
  return { live: checks.filter((run) => run.exit_code === null).at(-1) ?? null, ended: checks.filter((run) => run.exit_code !== null).at(-1) ?? null };
}

// What went wrong, by the word the check gives it (`webui_check_model.py`).
export const KINDS = {
  tool: "A program is missing", syntax: "Does not parse", "missing-file": "File not found", "missing-export": "Name not exported", start: "Did not start",
  console: "Logged an error", exception: "Uncaught error", request: "Request failed", notice: "Did not load", placeholder: "Never finished loading",
  empty: "Stayed empty", slow: "Still loading",
};

// Where the addresses the check opened come from, in the order they are counted.
export const SOURCES = [["page", "page"], ["view", "view"], ["collection", "Toolbox collection"], ["tool", "tool"], ["link", "linked view"]];

export const took = (seconds) => (seconds < 60 ? `${seconds.toFixed(1)} s` : `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`);

// Every problem of a result, the same one from several addresses as one entry with all of them: `{ kind, message, places }`.
export function problemsOf(result) {
  const found = [...result.static.findings, ...(result.browser.findings ?? []), ...(result.browser.visits ?? []).flatMap((visit) => visit.findings)];
  const entries = new Map();
  for (const { kind, message, where } of found) {
    const key = `${kind}\n${message}`;
    if (!entries.has(key)) entries.set(key, { kind, message, places: [] });
    entries.get(key).places.push(where);
  }
  return [...entries.values()];
}

// The result in a few words, for the view's card on the page and the head of the result.
export function verdictOf(result) {
  if (result.passed) return { text: result.browser.ran ? "Every page and view loaded" : "Every file reads well", tone: "good" };
  const count = problemsOf(result).length;
  return count > 0 ? { text: `${plural(count, "problem")} found`, tone: "bad" } : { text: "The pages were not opened", tone: "warn" };
}
