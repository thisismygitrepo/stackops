import type * as W from "../../../../../api/contracts";
import type { Preset } from "../../../context";
import { icon } from "../../../../../scripts/dom";
import { avatar, button, pill } from "../../../widgets";
import { runningLine } from "./running";
import { CAPABILITIES, ROLES, standingOf, wordsOf } from "./words";

export function MultiplexerCard({
  item,
  capabilities,
  holds,
  marked,
  platform,
  onPick,
  saving,
  info,
}: {
  item: W.MultiplexerView;
  capabilities: W.MultiplexerCapability[];
  holds: W.MultiplexerRole[];
  marked: Preset;
  platform: string;
  onPick: (role: W.MultiplexerRole, name: string) => void;
  saving?: string;
  info?: W.RunningView;
}) {
  const { title, about } = wordsOf(item.name);
  const standing = standingOf(item, platform);
  const ready = standing.id === "ready";
  const running = <div className="mux-state">{runningLine(info)}</div>;
  const way = <p className="mux-way">{standing.reason}</p>;
  // A role it holds is said whatever its standing. The other roles can be picked once it is ready; until then the one way on is the Apps page.
  const controls = item.roles.map((role: W.MultiplexerRole) => {
    if (holds.includes(role))
      return (
        <span key={role} className="mux-holds">
          {icon("check", 14)}
          <span>{ROLES[role].holds}</span>
        </span>
      );
    if (!ready) return null;
    const suggested = marked[role] === item.name;
    const working = saving === role + item.name;
    return button({
      key: role,
      label: ROLES[role].pick,
      small: true,
      disabled: !!saving,
      className: `mux-pick${suggested ? " suggested" : ""}${working ? " working" : ""}`,
      onclick: () => onPick(role, item.name),
    });
  });
  const forward = !ready && standing.href && (
    <a className="btn small" href={standing.href}>
      {icon("download", 14)}
      <span>{standing.action}</span>
    </a>
  );
  const works = capabilities.map(id => {
    const on = item.works_with.includes(id);
    const { label, what } = CAPABILITIES[id];
    return (
      <li key={id} className={on ? "on" : "off"} title={`${what} ${on ? "Works" : "Does not work"} with ${title}.`}>
        {icon(on ? "check" : "close", 12)}
        <span>{label}</span>
        <span className="mux-unseen">{on ? ", works" : ", does not work"}</span>
      </li>
    );
  });
  return (
    <article className={`mux-card lit ${standing.id}${holds.length ? " current" : ""}`} data-name={item.name} tabIndex={-1}>
      <header>
        {avatar(item.name, 44)}
        <div className="mux-card-title">
          <h3>{title}</h3>
          <span className="dim">{item.version ? `Version ${item.version}` : item.installed ? "Version unknown" : ""}</span>
        </div>
        {pill(standing.pill[0], standing.pill[1])}
      </header>
      <p className="mux-about">{about}</p>
      {ready ? running : way}
      <ul className="mux-works" aria-label="What else works with it">
        {works}
      </ul>
      <footer>
        {controls}
        {forward}
      </footer>
    </article>
  );
}
