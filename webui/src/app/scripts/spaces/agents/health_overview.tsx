import { icon } from "../../../../scripts/dom";
import { Search } from "../../controls";
import type { Activity } from "../../activity";
import { avatar, button, highlight, notice, pathChip, pill } from "../../widgets";
import { issueLine } from "./health_issue";
import { plural } from "../../words";
import { type HealthAgent, type HealthView, type Kind, type Resource, KINDS, matchesTerm, summarize } from "./health_model";

const FILTERS: { id: NonNullable<HealthView["filter"]>; label: string; test: (agent: HealthAgent) => boolean }[] = [
  { id: "all", label: "Known agents", test: () => true },
  { id: "installed", label: "Installed", test: agent => agent.installed },
  { id: "attention", label: "Need attention", test: agent => agent.issues.length > 0 },
  { id: "absent", label: "Not installed", test: agent => !agent.installed },
];

export const agentHash = (agent: HealthAgent, kind?: Kind) => `#/agents/health/${encodeURIComponent(agent.id)}${kind ? `/${kind}` : ""}`;

// While a search finds things inside an agent's setup, its numbers count the finds, so the row says where they are.
function matrixRow(agent: HealthAgent, term: string, found: Resource[]) {
  const hits = found.length;
  const sub =
    hits > 0
      ? `${hits === 1 ? "1 match" : `${hits.toLocaleString()} matches`} in its setup`
      : (agent.issues[0]?.title ?? agent.version ?? (agent.installed ? "Version unknown" : `“${agent.program}” was not found`));
  const open = () => {
    location.hash = agentHash(agent);
  };
  return (
    <tr
      className={`health-row${agent.installed ? "" : " absent"}${hits > 0 ? " finds" : ""}`}
      key={agent.id}
      tabIndex={0}
      onClick={event => {
        if (!(event.target instanceof Element && event.target.closest("a"))) open();
      }}
      onKeyDown={event => {
        if (event.key === "Enter" && event.target === event.currentTarget) open();
      }}
      role="link"
      aria-label={`Open ${agent.name}`}
    >
      <td className="who">
        <div>
          {avatar(agent.name, 34)}
          <span className="who-text">
            <strong>{highlight(agent.name, term)}</strong>
            <span className={hits > 0 ? "hit" : "dim"}>{sub}</span>
          </span>
        </div>
      </td>
      <td>
        {pill(agent.status.label, agent.status.tone)}
        {agent.asides.length > 0 && (
          <span className="aside-dot" title={agent.asides.map(aside => aside.text).join(" ")}>
            {icon("info", 14)}
          </span>
        )}
      </td>
      {KINDS.map(kind => {
        const count = hits > 0 ? found.filter(item => item.kind === kind.id).length : agent.counts[kind.id];
        const title =
          hits > 0 ? `${count === 1 ? "1 match" : `${count} matches`} in ${kind.label.toLowerCase()} — open` : `${plural(count, kind.one)} — open`;
        return (
          <td className="tally">
            {count > 0 ? (
              <a href={agentHash(agent, kind.id)} title={title}>
                {count.toLocaleString()}
              </a>
            ) : (
              <span className="none">–</span>
            )}
          </td>
        );
      })}
      <td className="go">{icon("chevron", 15)}</td>
    </tr>
  );
}

export function renderOverview({
  agents,
  view,
  update,
  activity,
}: {
  update: (patch: Partial<HealthView>) => void;
  agents: HealthAgent[];
  view: HealthView;
  activity: Activity;
}) {
  const { verdict, troubled, counts } = summarize(agents);
  const selected = view.filter ?? (counts.installed ? "installed" : "all");
  const term = view.term.trim().toLowerCase();
  // With no agent installed the list would be every known agent as an empty row: it waits until it is asked for.
  const unasked = counts.installed === 0 && view.filter === null && term === "";
  const filter = FILTERS.find(candidate => candidate.id === selected)!;

  const rows = agents
    .filter(filter.test)
    .map(agent => ({ agent, found: term === "" ? [] : agent.items.filter(item => item.present && matchesTerm(item, term)) }))
    .filter(({ agent, found }) => term === "" || found.length > 0 || agent.text.includes(term));

  const body = <tbody>{rows.map(({ agent, found }) => matrixRow(agent, term, found))}</tbody>;
  const shown = rows.some(({ found }) => found.length > 0) && <span className="count">Numbers count what was found</span>;
  const nothing =
    term !== ""
      ? { title: "Nothing matches that", body: `No agent in “${filter.label}” has “${view.term.trim()}” in its name or its setup.` }
      : { title: "Nobody here", body: "No agent falls under this heading right now." };
  const empty = !rows.length && <div className="health-empty">{notice({ glyph: term ? "search" : "bot", ...nothing })}</div>;
  const scroll = (
    <div className="table-scroll">
      <table className="health-matrix">
        <thead>
          <tr>
            <th>Agent</th>
            <th>State</th>
            {KINDS.map(kind => (
              <th className="tally" title={kind.blurb}>
                <span>
                  {icon(kind.glyph, 13)}
                  {kind.short}
                </span>
              </th>
            ))}
            <th />
          </tr>
        </thead>
        {body}
      </table>
    </div>
  );
  const tabs = FILTERS.map(filter => {
    const tab = (
      <button
        key={filter.id}
        onClick={() => update({ filter: filter.id })}
        aria-pressed={filter.id === selected}
        className={`health-tab ${filter.id}${counts[filter.id] === 0 ? " zero" : ""}`}
        type="button"
      >
        <strong>{counts[filter.id].toLocaleString()}</strong>
        <span>{filter.label}</span>
      </button>
    );
    return tab;
  });
  const search = <Search label="Find an agent, a skill, a file…" text={view.term} change={term => update({ term })} />;
  return (
    <div className="health-overview">
      <div className={`health-hero ${verdict.tone}`}>
        <span className="health-badge">{icon(verdict.glyph, 26)}</span>
        <div className="health-verdict">
          <h3>{verdict.title}</h3>
          <p>{verdict.body}</p>
        </div>
        {counts.installed === 0 ? (
          <a className="btn primary" href="#/apps">
            {icon("download", 16)}
            <span>Open Apps</span>
          </a>
        ) : (
          <div className="health-where">
            <span className="overline">Checked from</span>
            {pathChip(agents[0].directory)}
          </div>
        )}
      </div>
      {troubled.length > 0 && (
        <div className="health-issues">{troubled.flatMap(agent => agent.issues.map(issue => issueLine({ activity, agent, issue, lead: agent.name })))}</div>
      )}
      {unasked ? (
        <div className="health-known">
          {button({ label: `See the ${counts.all} agents StackOps knows`, glyph: "bot", small: true, tone: "ghost", onclick: () => update({ filter: "all" }) })}
        </div>
      ) : (
        <>
          <div className="health-bar">
            <div className="health-tabs" role="group" aria-label="Narrow the list">
              {tabs}
            </div>
            <span className="spacer" />
            {shown}
            {search}
          </div>
          {rows.length > 0 && scroll}
          {empty}
        </>
      )}
    </div>
  );
}
