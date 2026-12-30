import type { Stats, StatsRow, StatsValue } from "./stats_model";
import { button } from "../../widgets";
import { plural } from "../../words";
import { openWhich } from "./stats_which";
import { NOTES } from "./stats_words";
import { mark, meter } from "./tools_kit";

const verb = (count: number, one: string, many: string) => (count === 1 ? one : many);
// One line per secret, with the names it is listed for gathered into its note.
const bySecret = (values: StatsValue[]) =>
  [...Map.groupBy(values, value => value.row).entries()].map(([row, held]) => ({ ...row, names: held.map(value => value.name).join(", ") }));

// The entries that are empty or odd: nothing here stops the vault from working, and each is worth a look. `onRecords` goes to the secrets
// whose rotation record is incomplete, which the section above this one lists.
export function Odd({ view, onRecords }: { view: Stats; onRecords(): void }) {
  function line(tone: string, title: string, detail: string, label: string, action: (anchor: HTMLElement) => void) {
    const opener = button({ label, small: true, onclick: event => action(event.currentTarget) });
    return (
      <li key={title} className="vault-stats-odd-row">
        {mark(tone)}
        <div>
          <strong>{title}</strong>
          <p>{detail}</p>
        </div>
        {opener}
      </li>
    );
  }
  const { unloadable, blank, hollow, twins } = view.odd;
  const partial = view.standings.partial;
  const which =
    <Row extends StatsRow>(title: string, lede: string, rows: Row[], note?: (row: Row) => string) =>
    (anchor: HTMLElement) =>
      openWhich(anchor, { title, lede, rows, note });
  const lines = [
    unloadable.length > 0 &&
      line(
        "warn",
        `${plural(unloadable.length, "value name")} cannot be loaded into a terminal`,
        "A name loads as a variable, so it must be letters, digits and underscores, and must not start with a digit. A secret that holds such a name is refused when it is loaded.",
        "See which",
        which("Names that cannot be loaded", "Rename each in its login's form, and its secret loads again.", bySecret(unloadable), row => row.names),
      ),
    hollow.length > 0 &&
      line(
        "note",
        `${plural(hollow.length, "secret")} ${verb(hollow.length, "holds", "hold")} no value`,
        "There is nothing in it to load or to replace.",
        "See which",
        which("Secrets with no value", "Add a value in the login's form, or remove the secret.", hollow),
      ),
    blank.length > 0 &&
      line(
        "note",
        `${plural(blank.length, "value")} ${verb(blank.length, "is", "are")} blank`,
        "A name with nothing written in it: a placeholder that was never filled in, or a value that is meant to be empty.",
        "See which",
        which("Blank values", "The names below have nothing written in them.", bySecret(blank), row => row.names),
      ),
    twins.length > 0 &&
      line(
        "note",
        `${plural(
          twins.reduce((total, same) => total + same.length, 0),
          "login",
        )} share a name and an account`,
        "A tool that picks a login by its name cannot tell them apart.",
        "See which",
        which(
          "Logins that share a name and an account",
          "Give each a different account name in its form. Each is listed with its secrets.",
          twins.flat(),
          row => row.holds,
        ),
      ),
    partial > 0 &&
      line(
        "note",
        `${plural(partial, "rotation record")} ${verb(partial, "is", "are")} incomplete`,
        "A date or an interval is missing or cannot be used, so the page cannot tell when the secret is due.",
        verb(partial, "See it", "See them"),
        onRecords,
      ),
  ].filter(line => !!line);
  return (
    <section className="vault-stats-card">
      <header className="vault-stats-card-head">
        <h3>Worth a look</h3>
        <p>Entries that are empty or odd. None of them stops the vault from working.</p>
      </header>
      <ul className="vault-stats-odd">
        {lines.length ? (
          lines
        ) : (
          <li className="vault-stats-clear">
            {mark("good")}
            <span>
              Nothing odd found. Every secret holds a value, every value has something written in it, and every name can be loaded into a terminal.
            </span>
          </li>
        )}
      </ul>
    </section>
  );
}

export function Notes({ view }: { view: Stats }) {
  return (
    <section className="vault-stats-card">
      <header className="vault-stats-card-head">
        <h3>How well it is described</h3>
        <p>The notes a login or secret can carry, which make it easier to find and to tell apart. Press a line to see what goes without.</p>
      </header>
      <div className="vault-stats-notes">
        {NOTES.map(([note, of, words, without]) => {
          const whole = view.totals[of];
          const lacking = view.lacking[note];
          const kind = of === "logins" ? "Logins" : "Secrets";
          const row = (
            <button
              key={note}
              className="vault-stats-bar wide"
              type="button"
              disabled={lacking.length === 0}
              title={lacking.length === 0 ? "Every one of them does" : `See the ${lacking.length} that ${without}`}
              onClick={event =>
                openWhich<StatsRow>(event.currentTarget, {
                  title: `${kind} that ${without}`,
                  lede: `${lacking.length} of ${whole}. The note is added in the login's form.`,
                  rows: lacking,
                })
              }
            >
              <span>{`${kind} that ${words}`}</span>
              {meter(whole ? (whole - lacking.length) / whole : 0, "accent")}
              <b className="num">{`${whole - lacking.length} of ${whole}`}</b>
            </button>
          );
          return row;
        })}
      </div>
    </section>
  );
}
