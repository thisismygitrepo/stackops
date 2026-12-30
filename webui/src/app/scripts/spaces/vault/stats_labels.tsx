import { useState } from "react";
import type { Stats, StatsRow } from "./stats_model";
import { button } from "../../widgets";
import { plural } from "../../words";
import { openWhich } from "./stats_which";
import { LABEL_KINDS } from "./stats_words";
import { meter } from "./tools_kit";

const SHOWN_AT_FIRST = 6;

// The tags and scopes the vault uses, as a way in: each kind as a ranked list, and a press on a label shows who carries it.
export function Labels({ labels }: Pick<Stats, "labels">) {
  const [opened, setOpened] = useState(new Set<string>());
  function column(kind: (typeof LABEL_KINDS)[number]) {
    const rows = labels[kind.id];
    const top = rows[0]?.rows.length ?? 1;
    const line = (item: { label: string; rows: StatsRow[] }) => {
      const row = (
        <button
          key={item.label}
          className="vault-stats-bar"
          type="button"
          title={`See who carries “${item.label}”`}
          onClick={event =>
            openWhich(event.currentTarget, {
              title: `${kind.title.slice(0, -1)} “${item.label}”`,
              lede: `Carried by ${plural(item.rows.length, kind.of)}.`,
              rows: item.rows,
            })
          }
        >
          <span>{item.label}</span>
          {meter(item.rows.length / top, "accent")}
          <b className="num">{String(item.rows.length)}</b>
        </button>
      );
      return row;
    };
    return (
      <div key={kind.id} className="vault-stats-kind">
        <h4>
          {kind.title}
          {rows.length > 0 && <b className="num">{String(rows.length)}</b>}
        </h4>
        {rows.length === 0 ? <p className="dim">{kind.none}</p> : (opened.has(kind.id) ? rows : rows.slice(0, SHOWN_AT_FIRST)).map(line)}
        {rows.length > SHOWN_AT_FIRST &&
          !opened.has(kind.id) &&
          button({
            label: `Show all ${rows.length}`,
            small: true,
            tone: "ghost",
            onclick: () => setOpened(new Set(opened).add(kind.id)),
          })}
      </div>
    );
  }

  return (
    <section className="vault-stats-card">
      <header className="vault-stats-card-head">
        <h3>Tags and scopes</h3>
        <p>They are what a search and a load pick secrets by. Press one to see who carries it.</p>
      </header>
      <div className="vault-stats-kinds">{LABEL_KINDS.map(column)}</div>
    </section>
  );
}
