import type { ApiSummary } from "../../../../api/contracts";
import { request, state } from "../../../../scripts/state";
import { plural, relativeTime } from "../../words";
import { problemsOf, readState as readCheck, verdictOf } from "./check/words";
import { phaseOf, STATUS } from "./guide/docs_words";
import { docsRuns, readDocs } from "./guide/words";
import { readState as readBench } from "./maintain/words";
import { readTargets } from "./offline/words";
import { API, countEntries } from "./python_api/words";
import type { Area } from "./words";

export type Summary = { text: string; tone: string };

function commands() {
  const collections = [...state.nodes.values()].filter((node) => node.kind === "group").length;
  return Promise.resolve({ text: `${plural(state.boot.tree.leaves, "command")} in ${plural(collections, "collection")}`, tone: "" });
}

async function pythonApi() {
  const summary = await request<ApiSummary>("GET", `${API}/summary`);
  const size = `${countEntries(summary.entries)} in ${summary.modules.toLocaleString()} modules`;
  return summary.behind > 0 ? { text: `${size}. The shipped list is ${summary.behind.toLocaleString()} behind.`, tone: "warn" } : { text: size, tone: "" };
}

async function guide() {
  const [docs, runs] = await Promise.all([readDocs(), docsRuns()]);
  const phase = phaseOf(docs, runs).name;
  if (phase === "blocked") return { text: docs.blocker === "no_source" ? "Readme only, no source folder here" : "Readme only, the docs cannot run here yet", tone: "" };
  return { text: phase === "idle" ? "Docs can run from here" : `Docs server ${STATUS[phase].tag.toLowerCase()}`, tone: STATUS[phase].tone === "accent" ? "" : STATUS[phase].tone };
}

async function offline() {
  const { targets, problem } = await readTargets();
  if (problem) return { text: "The list of installers cannot be read", tone: "warn" };
  const published = targets.filter((target) => target.available).length;
  return { text: `${published} of ${targets.length} systems ${published === 1 ? "has" : "have"} a download`, tone: "" };
}

async function maintain() {
  const state = await readBench();
  if (!state.present) return { text: "Needs the source folder", tone: "" };
  if (state.checkout?.problem) return { text: "The source folder has no git history", tone: "warn" };
  if (state.committed_version && state.committed_version !== state.version) return { text: `${state.version} is bumped and not committed`, tone: "warn" };
  return { text: state.next_version ? `${state.version} now, ${state.next_version} next` : `${state.version} in the source`, tone: "" };
}

async function check() {
  const { result } = await readCheck();
  if (!result) return { text: "Not run on this machine yet", tone: "" };
  const verdict = verdictOf(result, result.passed ? 0 : problemsOf(result).length);
  return { text: `${verdict.text}, ${relativeTime(result.started_at)}`, tone: verdict.tone };
}

export const summaries = { commands, "python-api": pythonApi, guide, offline, maintain, check } satisfies Record<Area, () => Promise<Summary>>;
