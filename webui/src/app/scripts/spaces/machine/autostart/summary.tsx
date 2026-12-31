import { type StartupModel, type StartupSummary, FACETS, inUniverse, tally } from "./model";
import { icon } from "../../../../../scripts/dom";
import { STATES } from "./words";

// The page in one line: how many things start on their own, and how many of them are running, not running, turned off or stopped with
// an error. Each count narrows the list to its entries, and takes that off again when pressed a second time.
export function Summary({ model, view, toggle }: StartupSummary & { model: StartupModel }) {
  const entries = inUniverse(model, view);
  const states = tally(entries, FACETS.states);
  return (
    <div className="autostart-strip">
      <div className="autostart-headline">
        <strong className="autostart-figure">{entries.filter(entry => entry.enabled).length.toLocaleString()}</strong>
        <span>start on their own</span>
      </div>
      <div className="autostart-facts">
        {Object.entries(STATES).map(
          ([id, words]) =>
            (states.has(id) || view.picks.states.has(id)) && (
              <button
                key={id}
                className="autostart-fact"
                type="button"
                data-tone={words.tone}
                title={`Show only what is ${words.label.toLowerCase()}`}
                aria-pressed={view.picks.states.has(id)}
                onClick={() => toggle("states", id)}
              >
                {icon(words.glyph, 14)}
                <span>
                  {(states.get(id) ?? 0).toLocaleString()} {words.label.toLowerCase()}
                </span>
              </button>
            ),
        )}
      </div>
    </div>
  );
}
