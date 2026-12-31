import { useEffect, useState } from "react";
import { Search } from "../../controls";
import type { Activity } from "../../activity";
import { icon } from "../../../../scripts/dom";
import type { AppContext } from "../../context";
import { commandDetail } from "../../data";
import { toolButton } from "../../space_kit";
import { avatar, callout, keyValue, pathChip, pill, sectionHead } from "../../widgets";
import { type HealthAgent, type HealthView, type Kind, type Resource, KINDS, KIND_BY_ID, ORIGINS, matchesTerm } from "./health_model";
import { agentHash } from "./health_overview";
import { issueLine } from "./health_issue";
import { renderResources } from "./health_resources";

const AGENT_TOOLS = [
  ["agents run-interactive", "Start a chat", "play"],
  ["agents run-prompt", "Run a prompt", "sparkle"],
];

// What can be started for the agent on screen, with it filled in. A chat or a prompt is only offered for the agents those tools can drive.
function AgentActions({ agent, tools }: { agent: HealthAgent; tools: AppContext["tools"] }) {
  const [actions, setActions] = useState<React.ReactNode[]>([]);
  useEffect(() => {
    let current = true;
    void Promise.all(
      AGENT_TOOLS.map(async ([path, label, glyph]) => {
        const { parameters } = await commandDetail(path);
        return (
          parameters?.find(spec => spec.name === "agent")?.choices.includes(agent.id) &&
          toolButton(tools, path, { label, glyph, preset: { agent: agent.id } })
        );
      }),
    ).then(items => {
      if (current) setActions(items);
    });
    return () => {
      current = false;
    };
  }, [agent.id, tools]);
  return (
    <div className="chip-row">
      {toolButton(tools, "agents init", { label: "Set up this project", glyph: "wrench", preset: { agent: agent.id } })}
      {toolButton(tools, "agents add-skill", { label: "Add a skill", glyph: "sparkle" })}
      {toolButton(tools, "agents add-mcp", { label: "Add a tool server", glyph: "plug", preset: { agents: agent.id } })}
      {actions}
    </div>
  );
}

function limitsFold(agent: HealthAgent) {
  const remarks = [...agent.coverage.map((text: string) => ({ text, where: null })), ...agent.limits];
  return (
    remarks.length > 0 && (
      <details className="fold health-limits">
        <summary>
          {icon("chevron", 13)}
          <span>What this check covers, and what it cannot see</span>
          <b>{String(remarks.length)}</b>
        </summary>
        <ul>
          {remarks.map(({ text, where }) => (
            <li>
              <p>{text}</p>
              {where && (
                <span className="about">
                  <span className="dim">About</span>
                  {pathChip(where)}
                </span>
              )}
            </li>
          ))}
        </ul>
      </details>
    )
  );
}

// One agent, swapped in where the list was: what is wrong first, then everything it uses, one kind at a time.
export function renderDetail({
  agent,
  kind,
  view,
  update,
  activity,
  tools,
  previous,
  next,
}: {
  agent: HealthAgent;
  kind: string;
  view: HealthView;
  update: (patch: Partial<HealthView>) => void;
  activity: Activity;
  tools: AppContext["tools"];
  previous?: HealthAgent;
  next?: HealthAgent;
}) {
  const byKind = Object.groupBy(agent.items, item => item.kind);
  const specified = KINDS.find(({ id }) => id === kind);
  // With no kind in the address the view opens on the first kind that has something to show, and follows the search there.
  const choose = (matches: Partial<Record<Kind, Resource[]>>) =>
    (specified ?? KINDS.find(({ id }) => matches[id]?.length) ?? KINDS.find(({ id }) => agent.counts[id] > 0) ?? KINDS[0]).id;

  const origins = Object.keys(ORIGINS).filter((origin): origin is keyof typeof ORIGINS => agent.items.some(item => item.origin === origin));
  const selected = new Set([...view.origins].filter(origin => origins.includes(origin)));
  const term = view.term.trim().toLowerCase();
  const matches = Object.groupBy(
    agent.items.filter(item => (view.showEmpty || item.present) && (selected.size === 0 || selected.has(item.origin)) && matchesTerm(item, term)),
    item => item.kind,
  );
  const chosen = choose(matches);
  const all = byKind[chosen] ?? [];
  const emptyPlaces = all.filter(item => !item.present).length;
  const blurb = <p className="health-blurb dim">{KIND_BY_ID[chosen].blurb}</p>;
  const tabs = KINDS.map(entry => {
    const size = matches[entry.id]?.length ?? 0;
    return (
      <button
        key={entry.id}
        className={"chip-button" + (!size ? " zero" : "")}
        type="button"
        title={entry.blurb}
        aria-pressed={entry.id === chosen}
        onClick={() => {
          location.hash = agentHash(agent, entry.id);
        }}
      >
        {icon(entry.glyph, 14)}
        <span>{entry.label}</span>
        <b>{size}</b>
      </button>
    );
  });
  const present = origins.filter(origin => selected.has(origin) || agent.items.some(item => item.origin === origin && (view.showEmpty || item.present)));
  const originChips = present.map(origin => (
    <button
      key={origin}
      className="chip-button"
      type="button"
      title={ORIGINS[origin].hint}
      aria-pressed={selected.has(origin)}
      onClick={() => {
        const origins = new Set(selected);
        if (!origins.delete(origin)) origins.add(origin);
        update({ origins });
      }}
    >
      {ORIGINS[origin].label}
    </button>
  ));
  const showEmpty = (on: boolean) => update({ showEmpty: on });
  const emptyChip = emptyPlaces > 0 && (
    <button
      className="chip-button"
      type="button"
      title="Places this agent looks in where nothing was found."
      aria-pressed={view.showEmpty}
      onClick={() => showEmpty(!view.showEmpty)}
    >
      <span>Empty places</span>
      <b>{emptyPlaces}</b>
    </button>
  );
  const hosts =
    chosen === "server" ? agent.items.filter(item => item.kind === "configuration" && item.holdsServers && (view.showEmpty || item.present)) : [];
  const holder = (
    <div className="health-holder">
      {renderResources({
        activity,
        agent,
        kind: chosen,
        items: matches[chosen] ?? [],
        term,
        hiddenEmpty: view.showEmpty ? 0 : emptyPlaces,
        onShowEmpty: () => showEmpty(true),
      })}
      {hosts.length > 0
        ? [
            sectionHead("Files that can list tool servers"),
            renderResources({ activity, agent, kind: "configuration", items: hosts, term: "", hiddenEmpty: 0 }),
          ]
        : []}
    </div>
  );
  const search = <Search label={"Find in " + agent.name + "'s setup"} text={view.term} change={term => update({ term })} />;
  const find = (term: string) => {
    update({ term });
    if (specified) location.hash = agentHash(agent);
  };
  const asides = agent.asides.map(aside => (
    <p className="aside">
      {aside.text}
      <button className="link" type="button" onClick={() => find(aside.find)}>
        Show
      </button>
    </p>
  ));
  const facts: [string, React.ReactNode][] = [
    ["Program", agent.programPath ? pathChip(agent.programPath) : `“${agent.program}” was not found on this machine`],
    ["Checked from", pathChip(agent.directory)],
    ["Project", agent.projectRoot !== agent.directory && pathChip(agent.projectRoot)],
    ["Check", agent.thorough ? "In depth, made for this agent" : "Standard"],
  ];
  return (
    <div className="health-detail">
      <div className="health-nav">
        <a className="btn small" href="#/agents/health">
          {icon("back", 14)}
          <span>All agents</span>
        </a>
        <span className="spacer" />
        {previous && (
          <a className="btn small ghost" href={agentHash(previous)} title={`Previous: ${previous.name}`}>
            {icon("up", 14)}
            <span>{previous.name}</span>
          </a>
        )}
        {next && (
          <a className="btn small ghost" href={agentHash(next)} title={`Next: ${next.name}`}>
            <span>{next.name}</span>
            {icon("down", 14)}
          </a>
        )}
      </div>
      <header className={`health-agent${agent.installed ? "" : " absent"}`}>
        {avatar(agent.name, 52)}
        <div className="agent-id">
          <h3>
            {agent.name}
            {pill(agent.status.label, agent.status.tone)}
          </h3>
          <p className="dim">{agent.installed ? (agent.version ?? "Version unknown") : "Not installed on this machine"}</p>
        </div>
        {keyValue(facts)}
      </header>
      {agent.installed && <AgentActions key={agent.id} agent={agent} tools={tools} />}
      {(agent.issues.length > 0 || agent.asides.length > 0) && (
        <div className="health-issues">
          {agent.issues.map(issue => issueLine({ activity, agent, issue }))}
          {asides.length > 0 && callout({ tone: "", title: "Worth knowing", text: "", extra: asides })}
        </div>
      )}
      <div className="health-kinds" role="group" aria-label="Kind">
        {tabs}
      </div>
      <div className="health-filter">
        {search}
        {originChips.length > 1 && <div className="chip-row">{originChips}</div>}
        <span className="spacer" />
        {emptyChip}
      </div>
      {blurb}
      {holder}
      {limitsFold(agent)}
    </div>
  );
}
