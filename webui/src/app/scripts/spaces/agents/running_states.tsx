import type * as W from "../../../../api/contracts";
import { formatClock } from "../../../../scripts/dom";
import { pill } from "../../widgets";
import { plural } from "../../words";

// `place` is the place on this machine the agent was found in, `server` the TUIOS daemon that place was read from, and `machine` the
// other machine an agent of the fleet is on (fleet.tsx).
export type Agent = W.AgentSnapshot & { machine?: string; askProblem?: string; place?: string; server?: string | null };
export type PlaceRead = {
  id: string;
  name: string;
  state: "read" | "absent" | "failed" | "skipped";
  problem?: string;
  agents: Agent[];
  limitations: string[];
  observedAt: number;
  server: string | null;
};
type Group = "needs" | "working" | "quiet";

// The places agents run in on one machine, by the name `agents status --backend` takes, each with the name the page calls it by.
export const PLACES: [string, string][] = [
  ["tuios", "TUIOS"],
  ["herdr", "Herdr"],
  ["aoe", "AoE"],
  ["t3", "T3 Code"],
];
export const ON_REQUEST = "t3";

// What the status command reports (agents_status_assessment.py), in the words of the page: the pill, its colour, and which of the three
// groups the agent counts under. An agent whose process is gone reads as stopped, one that reported its task done as finished.
const STATES: Record<W.AgentStatus, { label: string; tone: string; group: Group }> = {
  waiting: { label: "Waiting on you", tone: "warn", group: "needs" },
  blocked: { label: "Blocked", tone: "warn", group: "needs" },
  failed: { label: "Failed", tone: "bad", group: "needs" },
  working: { label: "Working", tone: "accent", group: "working" },
  idle: { label: "Idle", tone: "", group: "quiet" },
  completed: { label: "Finished", tone: "good", group: "quiet" },
  unknown: { label: "Unclear", tone: "", group: "quiet" },
  unavailable: { label: "Stopped", tone: "", group: "quiet" },
};
const RANK: Record<Group, number> = { needs: 0, working: 1, quiet: 2 };
const stateOf = (agent: Agent) => STATES[agent.status] ?? STATES.unknown;

export const groupOf = (agent: Agent) => stateOf(agent).group;
export function statusPill(agent: Agent) {
  const finished = agent.status === "idle" && /completed/.test(agent.task_status);
  const { label, tone } = finished ? STATES.completed : stateOf(agent);
  return pill(label, tone);
}

// The question an agent is stopped on, or null when it is not waiting for an answer.
export function pendingQuestion(prompt: W.AgentSnapshot["prompt"]) {
  if (!prompt.found && !prompt.blocked) return null;
  const lines = Array.isArray(prompt.lines) ? prompt.lines.filter(line => typeof line === "string").join("\n") : "";
  return (
    lines ||
    (typeof prompt.message === "string" && prompt.message) ||
    (typeof prompt.reason === "string" && prompt.reason) ||
    "It says it needs an answer, but the question itself could not be read."
  );
}

// The ones that need the person stand first, then the ones at work; within a group the order the machine gave is kept.
export const sortByNeed = (agents: Agent[]) =>
  agents.map((agent, index) => ({ agent, index })).sort((a, b) => RANK[groupOf(a.agent)] - RANK[groupOf(b.agent)] || a.index - b.index).map(({ agent }) => agent);

// The line beside the panel's title: is anything stuck, and how many are at work.
export function summarize(agents: Agent[], machines: number) {
  if (agents.length === 0) return "";
  const count = (group: Group) => agents.filter(agent => groupOf(agent) === group).length;
  const needs = count("needs");
  const working = count("working");
  const quiet = count("quiet");
  return [needs > 0 && `${needs} ${needs === 1 ? "needs" : "need"} you`, working > 0 && `${working} working`, quiet > 0 && `${quiet} quiet`, machines > 1 && `on ${plural(machines, "machine")}`]
    .filter(part => part !== false)
    .join(" · ");
}

// Under the list: where on this machine it looked and when. A place whose program is not installed is left out.
export function lookedIn(reads: PlaceRead[], others: boolean) {
  const shown = reads.filter(read => read.state === "read" || read.state === "failed");
  const newest = Math.max(...reads.map(read => read.observedAt).filter(time => !Number.isNaN(time)));
  return (
    <span className="dim">
      {shown.length > 0 && (others ? "On this machine, looked in " : "Looked in ")}
      {shown.map((read, index) => (
        <span key={read.id}>
          {index > 0 && (index === shown.length - 1 ? " and " : ", ")}
          {read.state === "failed" ? (
            <span className="agent-unread" title={read.problem}>{`${read.name} (no answer)`}</span>
          ) : (
            `${read.name}${read.agents.length ? ` (${read.agents.length})` : ""}`
          )}
        </span>
      ))}
      {Number.isFinite(newest) && ` at ${formatClock(newest / 1000)}`}
    </span>
  );
}
