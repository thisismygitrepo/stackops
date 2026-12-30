import { useState, type Ref } from "react";
import type { Stats, StatsLogin } from "./stats_model";
import { button, pill } from "../../widgets";
import { plural } from "../../words";
import { openWhich } from "./stats_which";
import { mark, meter } from "./tools_kit";

const NAMES_AT_FIRST = 6;
const LOGINS_SHOWN = 6;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// The value names more than one secret gives a value to. A name is one variable in a terminal, so two secrets that give it different values
// cannot be loaded together; the ones that would stop a load come first. Which secrets share a value is told by a letter, never by the value.
export function Repeated({ repeated, ref }: Pick<Stats, "repeated"> & { ref: Ref<HTMLElement> }) {
  const [all, setAll] = useState(false);
  function line(item: Stats["repeated"][number]) {
    // The letters follow the order the secrets are listed in, so the first one is always A.
    const letters = new Map<number, string>();
    for (const value of item.given) if (!letters.has(value.variant)) letters.set(value.variant, LETTERS[letters.size] ?? String(letters.size + 1));
    const row = (
      <button
        key={item.name}
        className="vault-stats-name"
        type="button"
        title="See the secrets that give it a value"
        onClick={event =>
          openWhich(event.currentTarget, {
            title: item.name,
            lede:
              item.variants > 1
                ? `${plural(item.given.length, "secret")} give it ${item.variants} different values. The same letter means the same value.`
                : `${plural(item.given.length, "secret")} give it the same value, so loading them together works.`,
            rows: item.given
              .map(value => ({ ...value.row, letter: letters.get(value.variant)! }))
              .sort((left, right) => left.letter.localeCompare(right.letter)),
            note: shown => (item.variants > 1 ? `Value ${shown.letter}` : ""),
          })
        }
      >
        <code>{item.name}</code>
        <span className="dim num">{`in ${plural(item.given.length, "secret")}`}</span>
        {item.variants > 1 ? pill(`${item.variants} different values`, "warn") : pill("The same value")}
      </button>
    );
    return row;
  }

  return (
    <section ref={ref} className="vault-stats-card">
      <header className="vault-stats-card-head">
        <h3>Value names given more than once</h3>
        <p>
          A value's name becomes one variable in a terminal. Loading the secrets one at a time is fine. Loading several at once stops when two of them
          give one name different values.
        </p>
      </header>
      <div className="vault-stats-names">
        {!repeated.length ? (
          <p className="vault-stats-clear">
            {mark("good")}
            <span>Every value name is given by one secret only, so any of them can be loaded together.</span>
          </p>
        ) : (
          (all ? repeated : repeated.slice(0, NAMES_AT_FIRST)).map(line)
        )}
        {repeated.length > NAMES_AT_FIRST &&
          !all &&
          button({ label: `Show all ${repeated.length}`, small: true, tone: "ghost", onclick: () => setAll(true) })}
      </div>
    </section>
  );
}

export function Largest({ view, onShow }: { view: Stats; onShow(row: StatsLogin): void }) {
  const top = view.largest[0]?.values || 1;
  return (
    <section className="vault-stats-card">
      <header className="vault-stats-card-head">
        <h3>Largest logins</h3>
        <p>The logins that hold the most values. Press one to open it in the list.</p>
      </header>
      <div className="vault-stats-largest">
        {view.largest.slice(0, LOGINS_SHOWN).map((row, index) => (
          <button
            key={index}
            className="vault-stats-bar wide"
            type="button"
            title="Show this login in the list on the Vault page"
            onClick={() => onShow(row)}
          >
            <span>
              {row.login}
              {row.account && <span className="dim">{` · ${row.account}`}</span>}
            </span>
            {meter(row.values / top, "accent")}
            <b className="num">{`${plural(row.secrets, "secret")} · ${plural(row.values, "value")}`}</b>
          </button>
        ))}
      </div>
    </section>
  );
}
