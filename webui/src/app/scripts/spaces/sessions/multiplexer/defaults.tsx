import type * as W from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { avatar, button, pill } from "../../../widgets";
import { ROLES, standingOf, wordsOf } from "./words";

export function DefaultTile({
  role,
  chosen,
  item,
  platform,
  onKeep,
  saving,
  offer,
}: {
  role: W.MultiplexerRole;
  chosen: W.DefaultView;
  item: W.MultiplexerView;
  platform: string;
  onKeep: (role: W.MultiplexerRole, name: string) => void;
  saving?: string;
  // Whether the way to install or update it belongs here: it does while its card is not on the page.
  offer: boolean;
}) {
  const { title } = wordsOf(chosen.name);
  const words = ROLES[role];
  const standing = standingOf(item, platform);
  const issue = {
    unsupported: `${title} does not run on ${platform}, so ${words.stalled}. Pick another below.`,
    missing: `${title} is not installed, so ${words.stalled}. Install it, or pick another below.`,
    problem: `${title} cannot be used as it is, so ${words.stalled}. Update it, or pick another below.`,
  }[standing.id];
  const keep = button({
    label: "Keep it as my choice",
    small: true,
    tone: "ghost",
    title: "Saves it, so it stays the default even if the built-in one changes",
    className: saving === role + chosen.name ? "mux-pick working" : "mux-pick",
    disabled: !!saving,
    onclick: () => onKeep(role, chosen.name),
  });

  return (
    <article className={`mux-default${issue ? " warn" : ""}`}>
      <span className="overline">{words.label}</span>
      <div className="mux-default-name">
        {avatar(chosen.name, 46)}
        <strong>{title}</strong>
        {pill(chosen.chosen ? "Your choice" : "Built-in default", chosen.chosen ? "accent" : "")}
      </div>
      <p>{words.uses}</p>
      {!chosen.chosen && (
        <p className="mux-unpicked">
          <span>{`You have not picked one, so StackOps uses ${title}.`}</span>
          {!issue && keep}
        </p>
      )}
      {issue && (
        <p className="mux-issue">
          {icon("alert", 15)}
          <span>{issue}</span>
        </p>
      )}
      {issue && offer && standing.href && (
        <a className="btn small" href={standing.href}>
          {icon("download", 14)}
          <span>{standing.action}</span>
        </a>
      )}
    </article>
  );
}
