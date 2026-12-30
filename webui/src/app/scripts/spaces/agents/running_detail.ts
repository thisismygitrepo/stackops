import type * as W from "../../../../api/contracts";
import { type DomChild, h, icon } from "../../../../scripts/dom";
import { toneOf } from "../../result_view";
import { avatar, callout, copyChip, keyValue, pathChip, pill } from "../../widgets";
import { humanize, plural, relativeTime } from "../../words";
import { renderLooseText } from "./loose_text";

export type Agent = W.AgentSnapshot & { machine?: string; askProblem?: string };

const ADDRESS = "#/agents/running";
const TASK_LABEL = /^(First retained request|Retained goal context):\s*/;
const REPLY_LABEL = /^Latest retained agent reply:/;
const KINDS: Record<string, string> = { user: "You", goal_context: "Its standing goal" };
const NEEDS_YOU = new Set(["waiting", "blocked"]);

// Pane ids repeat across sessions in some backends, so an agent's address carries both. An agent of another machine (fleet.ts) has
// `machine`, that machine's name in the SSH config, and its address carries it as a third part.
export const agentHash = (agent: Agent) => `${ADDRESS}/${encodeURIComponent(agent.session)}/${encodeURIComponent(agent.window_id)}${agent.machine ? `/${encodeURIComponent(agent.machine)}` : ""}`;
export const findAgent = (agents: Agent[], [session, pane, machine = ""]: string[]) => agents.find((agent: Agent) => agent.session === session && agent.window_id === pane && (agent.machine ?? "") === machine);
export const agentName = (agent: Agent) => agent.window_name || agent.agent_session_name || agent.harness;
export const taskText = (agent: Agent) => agent.task.replace(TASK_LABEL, "");
export const statusPills = (agent: Agent) => [pill(humanize(agent.status), NEEDS_YOU.has(agent.status) ? "warn" : toneOf(agent.status) || "accent"), agent.task_status && pill(humanize(agent.task_status), toneOf(agent.task_status))];

function pendingQuestion(prompt: W.AgentSnapshot["prompt"]) {
  if (!prompt.found && !prompt.blocked) return null;
  const lines = Array.isArray(prompt.lines) ? prompt.lines.filter((line) => typeof line === "string").join("\n") : "";
  return lines || (typeof prompt.message === "string" && prompt.message) || (typeof prompt.reason === "string" && prompt.reason) || "It says it needs an answer, but the question itself could not be read.";
}

export const part = (title: string, when: string | undefined, ...content: (DomChild | DomChild[])[]) => h("section", { class: "agent-part" }, h("header", {}, h("h3", { text: title }), when && h("span", { class: "dim", title: when, text: relativeTime(when) })), ...content);

// Built only when opened: a long session keeps hundreds of lines. `opened` outlives a repaint, so a refresh leaves an open fold open.
export function fold(opened: Set<string>, title: string, size: number, build: () => Node) {
  const details = h("details", { class: "fold", open: opened.has(title) }, h("summary", {}, icon("chevron", 13), h("span", { text: title }), size > 0 && h("b", { text: String(size) })));
  if (details.open) details.append(build());
  else details.addEventListener("toggle", () => details.append(build()), { once: true });
  details.addEventListener("toggle", () => (details.open ? opened.add(title) : opened.delete(title)));
  return details;
}

function said(message: W.MessageRecord) {
  return h("li", {}, h("header", {}, h("strong", { text: KINDS[message.kind] ?? humanize(message.kind) }), message.timestamp && h("span", { class: "dim", title: message.timestamp, text: relativeTime(message.timestamp) })), renderLooseText(message.text, ""));
}

// One running agent, swapped in where the cards were, drawn from what the list already downloaded. Its header is styled by the classes of Health's one-agent header.
// `controls` are the buttons at the right of its top row: the one that asks it for an update and, for an agent of another machine, the
// one that opens that machine. `update` is what came of asking an agent of another machine, shown here since the Activity panel runs
// commands of this machine only.
export function renderAgent({ agent, opened, controls, update }: { agent: Agent; opened: Set<string>; controls: DomChild[]; update: DomChild }) {
  const { history, process } = agent;
  const question = pendingQuestion(agent.prompt);
  const first = history.messages.find((message: W.MessageRecord) => KINDS[message.kind]);
  const later = history.messages.filter((message: W.MessageRecord) => message !== first);
  const limits = [...new Set([...agent.limitations, ...history.limitations, ...process.limitations])];
  const facts: [string, DomChild][] = [
    ["Machine", agent.machine],
    ["Folder", agent.cwd && pathChip(agent.cwd)],
    ["Where", [agent.session, agent.workspace_name, agent.tab_name].filter(Boolean).join(" › ")],
    ["Pane", copyChip(agent.window_id)],
    ["Conversation", process.session_id && copyChip(process.session_id)],
  ];
  return h(
    "div",
    { class: "agent-open" },
    h(
      "div",
      { class: "health-nav" },
      h("a", { class: "btn small", href: ADDRESS }, icon("back", 14), h("span", { text: "All agents" })),
      h("span", { class: "spacer" }),
      controls,
    ),
    h(
      "header",
      { class: "health-agent" },
      avatar(agent.harness || "agent", 52),
      h("div", { class: "agent-id" }, h("h3", {}, agentName(agent), statusPills(agent)), h("p", { class: "dim", text: [agent.harness, process.pid && `process ${process.pid}`].filter(Boolean).join(" · ") })),
      keyValue(facts),
    ),
    question && callout({ tone: "warn", title: "Waiting on you", text: "", extra: h("pre", { class: "agent-question", text: question }) }),
    update,
    part("The task", first?.timestamp, renderLooseText(first ? first.text : taskText(agent), "")),
    history.latest_reply
      ? part("Its latest reply", history.latest_reply_at, renderLooseText(history.latest_reply, ""))
      : agent.latest_activity && part("Latest activity", "", h("p", { class: "dim", text: agent.latest_activity })),
    history.latest_reply && agent.latest_activity && !REPLY_LABEL.test(agent.latest_activity) && h("p", { class: "agent-latest dim", text: agent.latest_activity }),
    later.length + history.omitted_messages > 0 &&
      fold(opened, "What else you told it", later.length, () =>
        h("ol", { class: "agent-said" }, history.omitted_messages > 0 && h("li", { class: "dim", text: `${plural(history.omitted_messages, "earlier message")} not shown.` }), later.map(said)),
      ),
    agent.capture && fold(opened, "On screen now", 0, () => h("pre", { class: "agent-screen", text: agent.capture })),
    limits.length > 0 && fold(opened, "What this view cannot see", limits.length, () => h("ul", { class: "agent-limits" }, limits.map((text: string) => h("li", { text })))),
  );
}
