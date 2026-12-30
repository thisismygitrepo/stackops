import { useState } from "react";
import type * as Wire from "../../../../api/contracts";
import type { Activity } from "../../activity";
import { icon } from "../../../../scripts/dom";
import { button, highlight, iconButton, notice, pathChip, pill } from "../../widgets";
import { plural } from "../../words";
import { openResourceFile } from "./health_file";
import { type Resource, type ResourceRow, type HealthAgent, type Kind, KIND_BY_ID, ORIGINS, STATES, groupBySource } from "./health_model";
import { canRemove, removeResource } from "./health_remove";

const ROW_STEP = 12;
const MOMENT_LIMIT = 8;

const statePill = (id: Wire.DoctorResourceState) => pill(STATES[id].label, STATES[id].tone);
const originTag = (origin: Wire.DoctorOrigin) => (
  <span className={`origin ${origin}`} title={ORIGINS[origin].hint}>
    {ORIGINS[origin].label}
  </span>
);

function serverLine(detail: string) {
  const cut = detail.indexOf(": ");
  return cut < 0 ? "" : `Runs ${detail.slice(cut + 2)}`;
}

function what(row: ResourceRow, kind: Kind, term: string) {
  if (row.command) {
    const extra = row.moments.length - MOMENT_LIMIT;
    return (
      <div className="what">
        <code className="command" title={row.name}>
          {highlight(row.name, term)}
        </code>
        <div className="moments">
          <span className="dim">{row.moments.length === 1 ? "Runs at" : `Runs at ${row.moments.length} moments`}</span>
          {row.moments.slice(0, MOMENT_LIMIT).map(moment => (
            <span className="health-tag mono">{moment}</span>
          ))}
          {extra > 0 && <span className="health-tag" title={row.moments.slice(MOMENT_LIMIT).join(", ")}>{`+${extra} more`}</span>}
        </div>
      </div>
    );
  }
  const detail = kind === "server" ? serverLine(row.detail) : row.detail;
  return (
    <div className="what">
      <strong>
        {highlight(row.name, term)}
        {row.holdsServers && (
          <span className="health-tag" title="Tool servers can be listed in this file.">
            Tool servers go here
          </span>
        )}
      </strong>
      {detail && <p>{highlight(detail, term)}</p>}
    </div>
  );
}

// A row opens the file behind it in a window, and can be taken away. Under a shared file the window is offered once, on the file's own line.
function Line({
  activity,
  agent,
  row,
  kind,
  term,
  grouped,
}: {
  activity: Activity;
  agent: HealthAgent;
  row: ResourceRow;
  kind: Kind;
  term: string;
  grouped: boolean;
}) {
  const [gone, setGone] = useState(false);
  const states = row.command ? [...row.states] : row.state ? [row.state] : [];
  const remove = async () => {
    const removed = await removeResource({ activity, agent, row });
    if (removed) setGone(true);
    return removed;
  };
  const open = () =>
    openResourceFile({
      activity,
      agent: agent.id,
      kind,
      origin: row.origin,
      path: row.path,
      status: row.state,
      remove: canRemove(row) && !grouped ? remove : null,
    });
  const trash = canRemove(row) && iconButton("trash", `Remove this ${KIND_BY_ID[kind].one}`, remove, { className: "icon-btn danger" });
  const item = (
    <li
      onClick={event => {
        if (row.reachable && event.target instanceof Element && !event.target.closest("button, a") && String(getSelection()) === "") open();
      }}
      className={`health-item${gone ? " gone" : ""}${grouped ? " grouped" : ""}${row.present ? "" : " empty"}${row.reachable ? " opens" : ""}`}
    >
      {what(row, kind, term)}
      {!grouped && (
        <div className="where">
          {originTag(row.origin)}
          {pathChip(row.path)}
        </div>
      )}
      <div className="states">{states.map(statePill)}</div>
      <div className="acts">
        {row.reachable && !grouped && iconButton("eye", "Open this file", open)}
        {trash}
      </div>
    </li>
  );
  return item;
}

// One kind of thing for one agent, laid out by where it comes from.
function Resources({
  activity,
  agent,
  kind,
  items,
  term,
  hiddenEmpty,
  onShowEmpty,
}: {
  activity: Activity;
  agent: HealthAgent;
  kind: Kind;
  items: Resource[];
  term: string;
  hiddenEmpty: number;
  onShowEmpty?: () => void;
}) {
  const [limit, setLimit] = useState(ROW_STEP);
  const label = KIND_BY_ID[kind];
  if (items.length === 0) {
    const all = agent.items.filter(item => item.kind === kind);
    const nonePresent = all.every(item => !item.present);
    const places = `${agent.name} looks in ${plural(all.length, "place")} and found nothing there.`;
    const body =
      all.length === 0 ? `Nothing of this kind was found for ${agent.name}.` : nonePresent ? places : "Try clearing the search or the source filter.";
    const reveal =
      nonePresent &&
      hiddenEmpty > 0 &&
      button({ label: hiddenEmpty === 1 ? "Show that place" : "Show those places", small: true, onclick: onShowEmpty });
    return notice({ glyph: label.glyph, title: nonePresent ? `No ${label.one}s` : "Nothing matches these filters", body, action: reveal });
  }
  const groups = groupBySource(items, kind);
  const total = groups.reduce((sum, group) => sum + group.rows.length, 0);
  let room = limit;
  const nodes = [];
  for (const group of groups) {
    if (room <= 0) break;
    const rows = group.rows.slice(0, room);
    room -= rows.length;
    const shared = group.rows.length > 1;
    if (shared) {
      const open =
        group.rows[0].reachable &&
        button({
          label: "Open",
          glyph: "eye",
          small: true,
          tone: "ghost",
          title: "Open this file",
          onclick: () => openResourceFile({ activity, agent: agent.id, kind, origin: group.origin, path: group.path, status: null, remove: null }),
        });
      nodes.push(
        <li className="health-source">
          {icon("folder", 14)}
          {pathChip(group.path)}
          {originTag(group.origin)}
          <span className="dim">{`${plural(group.rows.length, kind === "hook" ? "command" : label.one)} from this file`}</span>
          {open}
        </li>,
      );
    }
    nodes.push(
      ...rows.map(row => <Line key={row.path + row.name} activity={activity} agent={agent} row={row} kind={kind} term={term} grouped={shared} />),
    );
  }
  return (
    <div className="health-resources">
      <ul className="health-list">{nodes}</ul>
      {total > limit && (
        <button className="btn small ghost health-more" type="button" onClick={() => setLimit(limit + ROW_STEP)}>
          Show {Math.min(ROW_STEP, total - limit)} more of {total}
        </button>
      )}
    </div>
  );
}

export function renderResources(props: Parameters<typeof Resources>[0]) {
  return <Resources key={props.agent.id + props.kind + props.term} {...props} />;
}
