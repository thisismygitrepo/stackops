import { useState } from "react";
import type * as W from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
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
export const agentHash = (agent: Agent) =>
  `${ADDRESS}/${encodeURIComponent(agent.session)}/${encodeURIComponent(agent.window_id)}${agent.machine ? `/${encodeURIComponent(agent.machine)}` : ""}`;
export const findAgent = (agents: Agent[], [session, pane, machine = ""]: string[]) =>
  agents.find((agent: Agent) => agent.session === session && agent.window_id === pane && (agent.machine ?? "") === machine);
export const agentName = (agent: Agent) => agent.window_name || agent.agent_session_name || agent.harness;
export const taskText = (agent: Agent) => agent.task.replace(TASK_LABEL, "");
export const statusPills = (agent: Agent) => [
  pill(humanize(agent.status), NEEDS_YOU.has(agent.status) ? "warn" : toneOf(agent.status) || "accent"),
  agent.task_status && pill(humanize(agent.task_status), toneOf(agent.task_status)),
];

function pendingQuestion(prompt: W.AgentSnapshot["prompt"]) {
  if (!prompt.found && !prompt.blocked) return null;
  const lines = Array.isArray(prompt.lines) ? prompt.lines.filter(line => typeof line === "string").join("\n") : "";
  return (
    lines ||
    (typeof prompt.message === "string" && prompt.message) ||
    (typeof prompt.reason === "string" && prompt.reason) ||
    "It says it needs an answer, but the question itself could not be read."
  );
}

export const part = (title: string, when: string | undefined, ...content: (React.ReactNode | React.ReactNode[])[]) => (
  <section className="agent-part">
    <header>
      <h3>{title}</h3>
      {when && (
        <span className="dim" title={when}>
          {relativeTime(when)}
        </span>
      )}
    </header>
    {content}
  </section>
);

// Built only when opened: a long session keeps hundreds of lines. `opened` outlives a repaint, so a refresh leaves an open fold open.
export function fold(opened: Set<string>, title: string, size: number, build: () => React.ReactNode) {
  return <Fold key={title} opened={opened} title={title} size={size} build={build} />;
}
function Fold({ opened, title, size, build }: { opened: Set<string>; title: string; size: number; build: () => React.ReactNode }) {
  const [open, setOpen] = useState(() => opened.has(title));
  return (
    <details
      className="fold"
      open={open}
      onToggle={e => {
        const visible = e.currentTarget.open;
        setOpen(visible);
        if (visible) opened.add(title);
        else opened.delete(title);
      }}
    >
      <summary>
        {icon("chevron", 13)}
        <span>{title}</span>
        {size > 0 && <b>{size}</b>}
      </summary>
      {open && build()}
    </details>
  );
}

function said(message: W.MessageRecord) {
  return (
    <li>
      <header>
        <strong>{KINDS[message.kind] ?? humanize(message.kind)}</strong>
        {message.timestamp && (
          <span className="dim" title={message.timestamp}>
            {relativeTime(message.timestamp)}
          </span>
        )}
      </header>
      {renderLooseText(message.text, "")}
    </li>
  );
}

// One running agent, swapped in where the cards were, drawn from what the list already downloaded. Its header is styled by the classes of Health's one-agent header.
// `controls` are the buttons at the right of its top row: the one that asks it for an update and, for an agent of another machine, the
// one that opens that machine. `update` is what came of asking an agent of another machine, shown here since the Activity panel runs
// commands of this machine only.
export function renderAgent({
  agent,
  opened,
  controls,
  update,
}: {
  agent: Agent;
  opened: Set<string>;
  controls: React.ReactNode[];
  update: React.ReactNode;
}) {
  const { history, process } = agent;
  const question = pendingQuestion(agent.prompt);
  const first = history.messages.find((message: W.MessageRecord) => KINDS[message.kind]);
  const later = history.messages.filter((message: W.MessageRecord) => message !== first);
  const limits = [...new Set([...agent.limitations, ...history.limitations, ...process.limitations])];
  const facts: [string, React.ReactNode][] = [
    ["Machine", agent.machine],
    ["Folder", agent.cwd && pathChip(agent.cwd)],
    ["Where", [agent.session, agent.workspace_name, agent.tab_name].filter(Boolean).join(" › ")],
    ["Pane", copyChip(agent.window_id)],
    ["Conversation", process.session_id && copyChip(process.session_id)],
  ];
  return (
    <div className="agent-open">
      <div className="health-nav">
        <a className="btn small" href={ADDRESS}>
          {icon("back", 14)}
          <span>All agents</span>
        </a>
        <span className="spacer" />
        {controls}
      </div>
      <header className="health-agent">
        {avatar(agent.harness || "agent", 52)}
        <div className="agent-id">
          <h3>
            {agentName(agent)}
            {statusPills(agent)}
          </h3>
          <p className="dim">{[agent.harness, process.pid && `process ${process.pid}`].filter(Boolean).join(" · ")}</p>
        </div>
        {keyValue(facts)}
      </header>
      {question && callout({ tone: "warn", title: "Waiting on you", text: "", extra: <pre className="agent-question">{question}</pre> })}
      {update}
      {part("The task", first?.timestamp, renderLooseText(first ? first.text : taskText(agent), ""))}
      {history.latest_reply
        ? part("Its latest reply", history.latest_reply_at, renderLooseText(history.latest_reply, ""))
        : agent.latest_activity && part("Latest activity", "", <p className="dim">{agent.latest_activity}</p>)}
      {history.latest_reply && agent.latest_activity && !REPLY_LABEL.test(agent.latest_activity) && (
        <p className="agent-latest dim">{agent.latest_activity}</p>
      )}
      {later.length + history.omitted_messages > 0 &&
        fold(opened, "What else you told it", later.length, () => (
          <ol className="agent-said">
            {history.omitted_messages > 0 && <li className="dim">{`${plural(history.omitted_messages, "earlier message")} not shown.`}</li>}
            {later.map(said)}
          </ol>
        ))}
      {agent.capture && fold(opened, "On screen now", 0, () => <pre className="agent-screen">{agent.capture}</pre>)}
      {limits.length > 0 &&
        fold(opened, "What this view cannot see", limits.length, () => (
          <ul className="agent-limits">
            {limits.map((text: string) => (
              <li>{text}</li>
            ))}
          </ul>
        ))}
    </div>
  );
}
