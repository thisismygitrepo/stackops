import type * as W from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { button, highlight, pill } from "../../../widgets";
import { relativeTime } from "../../../words";
import { countRepositories, standingWords } from "../words";
import { STATES, STATE_ORDER, differenceWords } from "./words";

export type Comparison = { phase: "loading" } | { phase: "failed"; message: string } | { phase: "done"; data: W.ComparisonView };
export type Shown = { open: boolean; only: string };

// One repository of a version: where the version had it, and once the version was compared with now, where it stands and what is different.
function repositoryRow(snapshot: W.SnapshotView, compared: W.ComparedRepository | undefined) {
  const state = compared ? STATES[compared.state] : null;
  return (
    <li key={snapshot.path} className={`projects-versions-row ${compared?.state ?? ""}`}>
      <span className="projects-versions-mark" title={state?.word}>
        {icon(state?.glyph ?? "branch", 14)}
      </span>
      <strong title={snapshot.path}>
        {snapshot.path}
        {snapshot.guarded && (
          <span className="projects-versions-lock" title={`Kept as an encrypted copy in ${snapshot.cloud}`}>
            {icon("lock", 12)}
          </span>
        )}
      </strong>
      <code title={`Saved at commit ${snapshot.commit}`}>{standingWords(snapshot)}</code>
      {compared ? (
        <code className="now" title={compared.now ? `Now at commit ${compared.now.commit}` : ""}>
          {compared.now ? standingWords(compared.now) : "not here"}
        </code>
      ) : (
        <span />
      )}
      <span className="projects-versions-said">
        {compared ? differenceWords(compared) : snapshot.dirty ? "It held uncommitted work when this was saved." : ""}
      </span>
    </li>
  );
}

// A saved version as a card: its name and note, what it covers, one dot for each repository, and the two things to do with it. The dots take
// the colours of the comparison once there is one. `shown` holds the page's memory of this card: whether it is open and which verdict its
// rows are narrowed to.
export function VersionCard({
  version,
  date,
  comparison,
  shown,
  term,
  onCompare,
  onGoBack,
  onChange,
}: {
  version: W.VersionView;
  date: number | null;
  comparison: Comparison | undefined;
  shown: Shown;
  term: string;
  onCompare: () => void;
  onGoBack: () => void;
  onChange: (change: Partial<Shown>) => void;
}) {
  const record = version.dirty > 0;
  const compared = comparison?.phase === "done" ? new Map(comparison.data.repositories.map(repository => [repository.path, repository])) : null;
  const counts: Record<string, number> =
    comparison?.phase === "done"
      ? Object.fromEntries(STATE_ORDER.map(state => [state, comparison.data.repositories.filter(repository => repository.state === state).length]))
      : {};
  const rank = (snapshot: W.SnapshotView) => (compared ? STATE_ORDER.indexOf(compared.get(snapshot.path)!.state) : 0);
  const rows = !shown.open
    ? []
    : version.repositories
        .filter((snapshot: W.SnapshotView) => !compared || !shown.only || compared.get(snapshot.path)!.state === shown.only)
        .sort((left, right) => rank(left) - rank(right) || left.path.localeCompare(right.path));
  const toggle = (
    <button className="projects-versions-toggle" type="button" aria-expanded={shown.open} onClick={() => onChange({ open: !shown.open })}>
      {icon("chevron", 14)}
      <span>{shown.open ? "Hide the repositories" : `Show the ${countRepositories(version.repositories.length)}`}</span>
    </button>
  );
  const compare = button({
    label: comparison?.phase === "loading" ? "Comparing" : compared ? "Compare again" : "Compare with now",
    glyph: "sync",
    small: true,
    title:
      "Reads every repository of this version and says which ones are somewhere else now. Repositories on a Git host are checked against the host, so this needs the network.",
    disabled: comparison?.phase === "loading",
    onclick: onCompare,
  });

  const goBack = button({
    label: "Go back to this",
    glyph: "back",
    small: true,
    title: "Shows what would move first, and asks before it changes anything",
    disabled: record,
    onclick: onGoBack,
  });

  return (
    <article
      className={`projects-versions-item${record ? " record" : ""}${comparison?.phase === "loading" ? " busy" : ""}`}
      data-version={version.version}
    >
      <header>
        <span
          className="projects-versions-order"
          title={`Saved ${ordinal(version.position + 1)} in this workspace`}
        >{`#${version.position + 1}`}</span>
        <div className="projects-versions-name">
          <h3>{highlight(version.version, term)}</h3>
          <p>{highlight(version.message, term)}</p>
        </div>
        <div className="projects-versions-actions">
          {compare}
          {goBack}
        </div>
      </header>
      <div className="projects-versions-facts">
        {pill(countRepositories(version.repositories.length))}
        {version.guarded > 0 && (
          <span className="pill accent" title="Repositories kept as an encrypted copy in cloud storage">
            {icon("lock", 12)}
            {`${version.guarded} guarded`}
          </span>
        )}
        {date !== null && (
          <span
            className="pill"
            title="A version does not record when it was saved. This is the date of the newest commit in it, so it was saved after that."
          >
            {icon("clock", 12)}
            {`newest commit ${relativeTime(date)}`}
          </span>
        )}
        {record && <span className="pill warn">{`${version.dirty} had uncommitted work`}</span>}
        <span
          className="projects-versions-dots"
          role="img"
          aria-label={
            compared
              ? STATE_ORDER.filter(state => counts[state] > 0)
                  .map(state => `${counts[state]} ${STATES[state].word.toLowerCase()}`)
                  .join(", ")
              : countRepositories(version.repositories.length)
          }
        >
          {version.repositories.map((snapshot: W.SnapshotView) => (
            <i
              key={snapshot.path}
              className={compared ? compared.get(snapshot.path)!.state : snapshot.dirty ? "was-dirty" : ""}
              title={`${snapshot.path}${compared ? `: ${STATES[compared.get(snapshot.path)!.state].word}` : ""}`}
            />
          ))}
        </span>
      </div>
      {record && (
        <p className="projects-versions-reason">
          {icon("info", 14)}
          <span>
            A record only. Uncommitted work is not kept in a version, so there is no going back to this one. It can still be compared with now.
          </span>
        </p>
      )}
      {comparison?.phase === "failed" && (
        <p className="projects-versions-reason bad">
          {icon("alert", 14)}
          <span>{`The comparison stopped. ${comparison.message.replace(/[.\s]*$/, "")}. It asks each Git host which branches it has, so it needs the network.`}</span>
        </p>
      )}
      {compared && (
        <div className="chip-row projects-versions-verdicts">
          {STATE_ORDER.filter(state => counts[state] > 0).map(state => (
            <button
              key={state}
              className={`chip-button ${state}`}
              type="button"
              aria-pressed={shown.only === state}
              title="Show only these"
              onClick={() => onChange({ open: true, only: shown.only === state ? "" : state })}
            >
              {icon(STATES[state].glyph, 13)}
              {STATES[state].word}
              <b>{String(counts[state])}</b>
            </button>
          ))}
        </div>
      )}
      {toggle}
      {shown.open && (
        <ul className={`projects-versions-rows${compared ? " compared" : ""}`}>
          <li className="projects-versions-row head" aria-hidden="true">
            <span />
            <span>Repository</span>
            <span>Saved at</span>
            <span>{compared ? "Now" : ""}</span>
            <span>{compared ? "What is different" : ""}</span>
          </li>
          {rows.map((snapshot: W.SnapshotView) => repositoryRow(snapshot, compared?.get(snapshot.path)))}
        </ul>
      )}
    </article>
  );
}

function ordinal(number: number) {
  const tail = number % 100;
  return `${number}${tail >= 11 && tail <= 13 ? "th" : (["th", "st", "nd", "rd"][number % 10] ?? "th")}`;
}
