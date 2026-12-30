import type { Stats, StatsSecret, shape } from "./stats_model";
import { icon } from "../../../../scripts/dom";
import { plural } from "../../words";
import { AgeingList } from "./stats_ageing_list";
import { STANDINGS, bucketTitle, dayWords, rotationWords, secretWords, standingWords } from "./stats_words";
import { mark } from "./tools_kit";

type Ageing = { model: ReturnType<typeof shape>; view: Stats };
export type Choice = { kind: "bucket" | "standing"; id: string };

const DOTS_AT_MOST = 24;

// The sentence the section opens with: the most pressing thing about replacement, whatever it is.
function verdictOf({ standings, secrets }: Stats, soonDays: number) {
  const first = secrets[0];
  if (standings.due > 0) {
    const more = standings.soon > 0 ? ` ${standings.soon} more ${standings.soon === 1 ? "comes" : "come"} due within ${soonDays} days.` : "";
    return {
      tone: "bad",
      title: `${plural(standings.due, "secret")} ${standings.due === 1 ? "is" : "are"} overdue for replacement`,
      body: `${standings.due === 1 ? "It has" : "The longest has"} waited ${plural(-first.left, "day")} past its own interval.${more}`,
    };
  }
  if (standings.soon > 0) {
    return {
      tone: "warn",
      title: `${plural(standings.soon, "secret")} ${standings.soon === 1 ? "comes" : "come"} due within ${soonDays} days`,
      body: `Nothing is overdue. The first is ${secretWords(first)}, ${first.left === 0 ? "due today" : `in ${plural(first.left, "day")}`}.`,
    };
  }
  if (standings.fine > 0)
    return {
      tone: "good",
      title: "Nothing is due for replacement",
      body: `The next one comes due in ${plural(first.left, "day")}: ${secretWords(first)}.`,
    };
  return {
    tone: "note",
    title: "No secret is on a replacement schedule",
    body: "A secret that records the day it was last replaced and how often that should happen shows here when it is due. Replace one to start its record.",
  };
}

// When the secrets are due for replacement: a verdict, how all of them stand, a timeline of the ones on a schedule, and the list behind it.
// A press on a standing or on a column of the timeline narrows the list to it; a second press shows every secret again.
export function Ageing({
  view,
  model,
  onShow,
  onReplace,
  choice,
  setChoice,
  ref,
}: Ageing & {
  onShow(row: StatsSecret): void;
  onReplace(row: StatsSecret): void;
  choice: Choice | null;
  setChoice(value: Choice | null): void;
  ref: React.Ref<HTMLElement>;
}) {
  const { standings, secrets, buckets } = view;
  const found = verdictOf(view, model.soonDays);
  const rowsOf = (pick: Choice) =>
    pick.kind === "standing" ? secrets.filter(row => row.standing === pick.id) : buckets.find(bucket => bucket.id === pick.id)!.rows;
  const chosen = choice && rowsOf(choice).length ? choice : null;
  const choose = (next: Choice) => setChoice(chosen?.kind === next.kind && chosen.id === next.id ? null : next);
  const present = STANDINGS.filter(standing => standings[standing.id] > 0);
  const legendLabel = (standing: (typeof STANDINGS)[number]) => (standing.id === "soon" ? `Due within ${model.soonDays} days` : standing.label);
  const sign =
    found.tone === "bad" || found.tone === "warn" ? (
      <span className={`vault-tools-mark ${found.tone}`}>{icon("clock", 22)}</span>
    ) : (
      mark(found.tone, 22)
    );
  const scheduled = standings.due + standings.soon + standings.fine;
  const height = Math.max(3, Math.min(6, Math.max(...buckets.map(bucket => bucket.rows.length))));
  const several = new Set(secrets.map(row => row.source)).size > 1;
  const bucket = chosen?.kind === "bucket" && buckets.find(candidate => candidate.id === chosen?.id);
  const rows = chosen ? rowsOf(chosen) : secrets;
  const heading = !chosen
    ? `All ${plural(secrets.length, "secret")}, most pressing first`
    : `${bucket ? bucketTitle(bucket) : legendLabel(standingWords(chosen.id))} · ${plural(rows.length, "secret")}`;
  function column(bucket: Stats["buckets"][number]) {
    const count = bucket.rows.length;
    const dots = bucket.rows
      .slice(0, count > DOTS_AT_MOST ? DOTS_AT_MOST - 1 : DOTS_AT_MOST)
      .map((row, index) => <i key={index} title={`${secretWords(row)}: ${rotationWords(row).text.toLowerCase()}`} />);
    const says =
      count === 0
        ? `${bucketTitle(bucket)}: none`
        : `${bucketTitle(bucket)}: ${plural(count, "secret")}. Press to list ${count === 1 ? "it" : "them"}.`;
    return (
      <button
        key={bucket.id}
        className={`vault-stats-bucket ${bucket.tone}`}
        type="button"
        disabled={count === 0}
        data-pick={`bucket:${bucket.id}`}
        aria-pressed={chosen?.kind === "bucket" && chosen.id === bucket.id}
        title={says}
        aria-label={says}
        onClick={() => choose({ kind: "bucket", id: bucket.id })}
      >
        <span className="vault-stats-dots">
          {dots}
          {count > DOTS_AT_MOST && <em>{`+${count - dots.length}`}</em>}
        </span>
        <b className="num">{count === 0 ? "" : String(count)}</b>
        <span>{bucket.label}</span>
      </button>
    );
  }

  return (
    <section ref={ref} className="vault-stats-card vault-stats-ageing">
      <header className="vault-stats-verdict">
        {sign}
        <div>
          <h2>{found.title}</h2>
          <p>{found.body}</p>
        </div>
      </header>
      <div className="vault-stats-standing">
        {present.length > 1 && (
          <div
            className="vault-stats-split"
            role="img"
            aria-label={`Of ${plural(secrets.length, "secret")}: ${present.map(s => `${standings[s.id]} ${legendLabel(s).toLowerCase()}`).join(", ")}`}
          >
            {present.map(s => (
              <i
                key={s.id}
                className={s.tone}
                style={{ flexGrow: standings[s.id] }}
                title={`${legendLabel(s)}: ${standings[s.id]} of ${plural(secrets.length, "secret")}`}
              />
            ))}
          </div>
        )}
        <div className="vault-stats-legend">
          {present.map(s => (
            <button
              key={s.id}
              className="vault-stats-key"
              type="button"
              data-pick={`standing:${s.id}`}
              aria-pressed={chosen?.kind === "standing" && chosen.id === s.id}
              title={s.blurb || `Due in ${model.soonDays} days or fewer`}
              onClick={() => choose({ kind: "standing", id: s.id })}
            >
              <i className={s.tone} />
              <span>{legendLabel(s)}</span>
              <b>{standings[s.id]}</b>
            </button>
          ))}
        </div>
      </div>
      {scheduled > 0 && (
        <div className="vault-stats-timeline" style={{ "--rows": height } as React.CSSProperties}>
          <span className="vault-stats-axis late">Overdue by</span>
          <span className="vault-stats-axis now">
            <strong>Today</strong>
            <span className="dim">{dayWords(model.today).replace(/\s\d{4}$/, "")}</span>
          </span>
          <span className="vault-stats-axis">Due in</span>
          {buckets.filter(bucket => bucket.late).map(column)}
          <span className="vault-stats-today" />
          {buckets.filter(bucket => !bucket.late).map(column)}
        </div>
      )}
      <AgeingList
        key={heading}
        onShow={onShow}
        onReplace={onReplace}
        onClear={() => setChoice(null)}
        shown={{ rows, heading: secrets.length === 1 && !chosen ? "The one secret" : heading, narrowed: Boolean(chosen), several }}
      />
    </section>
  );
}
