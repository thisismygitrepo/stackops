import { useState } from "react";
import type { StatsSecret } from "./stats_model";
import { button, pill } from "../../widgets";
import { plural } from "../../words";
import { rotationWords } from "./stats_words";
import { placeTag } from "./login_list";

type Shown = { rows: StatsSecret[]; heading: string; narrowed: boolean; several: boolean };

const SHOWN_AT_FIRST = 8;
const share = (part: number, whole: number) => `${Math.max(0, Math.min(1, part / whole)) * 100}%`;

// How much of its interval a secret has used. One that is overdue shows its whole wait instead: the interval, then the time past it, to
// scale, so a day late and a year late do not look alike.
function gauge(row: StatsSecret) {
  const { age, every } = row.rotation!;
  if (row.standing === "due") {
    return (
      <span
        className="vault-stats-gauge"
        role="img"
        aria-label={`${plural(every, "day")} of interval, then ${plural(age - every, "day")} past it`}
        title={`Its ${plural(every, "day")} of interval, then ${plural(age - every, "day")} past it`}
      >
        <i className="spent" style={{ width: `${share(every, age)}` }} />
        <i className="bad" style={{ width: `${share(age - every, age)}` }} />
      </span>
    );
  }
  const tone = row.standing === "soon" ? "warn" : "calm";
  return (
    <span
      className="vault-stats-gauge"
      role="img"
      aria-label={`${age} of ${plural(every, "day")} used`}
      title={`${age} of ${plural(every, "day")} used`}
    >
      <i className={tone} style={{ width: `${share(age, every)}` }} />
    </span>
  );
}

// The secrets behind the figures above it, most pressing first: where each stands, what its record says, and the way to replace it.
// `onShow` goes to the login in the list on the Vault page, `onReplace` to the tool that takes the new values, `onClear` undoes a narrowing.
export function AgeingList({
  onShow,
  onReplace,
  onClear,
  shown,
}: {
  shown: Shown;
  onShow(row: StatsSecret): void;
  onReplace(row: StatsSecret): void;
  onClear(): void;
}) {
  const [all, setAll] = useState(false);
  function line(row: StatsSecret, index: number) {
    const words = rotationWords(row);
    const scheduled = ["due", "soon", "fine"].includes(row.standing);
    return (
      <li key={index} className="vault-stats-row">
        <button className="vault-stats-row-name" type="button" title="Show this login in the list on the Vault page" onClick={() => onShow(row)}>
          <strong>
            {row.login}
            {row.account && <span className="dim">{` · ${row.account}`}</span>}
          </strong>
          <span>
            {row.secret}
            {shown.several && placeTag(row.source)}
          </span>
        </button>
        <div className="vault-stats-row-gauge">
          {scheduled && gauge(row)}
          <span className="dim">{words.detail}</span>
        </div>
        <span className="vault-stats-row-state">
          {pill(words.text, words.tone)}
          {row.rotation?.owner && (
            <span className="dim" title="Who replaces it">
              {row.rotation.owner}
            </span>
          )}
        </span>
        {button({
          label: "Replace",
          small: true,
          title: "Opens the tool that takes its new values and records today as the day it was replaced",
          onclick: () => onReplace(row),
        })}
      </li>
    );
  }

  return (
    <div className="vault-stats-list">
      <div className="vault-stats-list-head">
        <h3>{shown.heading}</h3>
        {shown.narrowed && button({ label: "Show every secret", glyph: "close", small: true, tone: "ghost", onclick: onClear })}
      </div>
      <ul className="vault-stats-rows">{(all ? shown.rows : shown.rows.slice(0, SHOWN_AT_FIRST)).map(line)}</ul>
      <div className="vault-stats-more">
        {shown.rows.length > SHOWN_AT_FIRST &&
          !all &&
          button({ label: `Show all ${shown.rows.length}`, small: true, tone: "ghost", onclick: () => setAll(true) })}
      </div>
    </div>
  );
}
