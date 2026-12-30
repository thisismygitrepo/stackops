import { type StartupModel, type StartupSummary, FACETS, inUniverse, tally } from "./model";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { KINDS, MANNERS, SCOPES, STATES, systemName, whoseWords } from "./words";

const manners = Object.keys(MANNERS) as Wire.StartManner[];
const scopes = Object.keys(SCOPES) as Wire.AutostartScope[];

function meter(
  id: string,
  label: string,
  hint: string,
  total: number,
  largest: number,
  pressed: boolean,
  click: () => void,
  aside: boolean,
  lead: React.ReactNode,
) {
  if (!total && !pressed) return null;
  return (
    <button
      key={id}
      className={aside ? "autostart-meter aside" : "autostart-meter"}
      type="button"
      title={hint}
      aria-pressed={pressed}
      onClick={click}
    >
      {lead}
      <span className="autostart-meter-name">
        {label}
        <em>{aside && "not shown"}</em>
      </span>
      <b className="num">{total.toLocaleString()}</b>
      <span className="autostart-track">
        <i style={{ "--share": Math.min(1, total / Math.max(largest, 1)) } as React.CSSProperties} />
      </span>
    </button>
  );
}

export function Summary({ model, view, toggle, pickCell, setSystem }: StartupSummary & { model: StartupModel }) {
  const entries = inUniverse(model, view);
  const standard = model.entries.filter(entry => entry.stock).length;
  const states = tally(entries, FACETS.states);
  const counts = tally(entries, FACETS.manners);
  const largest = Math.max(1, ...tally(entries, FACETS.scopes).values());
  const words = whoseWords(model.platform);
  const owners = Object.keys(words) as Wire.Whose[];
  const whose = tally(model.entries, FACETS.whose);
  const ownerMax = Math.max(1, ...owners.filter(id => view.system || id !== "system").map(id => whose.get(id) ?? 0));
  const kinds = tally(entries, FACETS.kinds);
  const kindMax = Math.max(1, ...kinds.values());
  const { picks } = view;
  const narrowed = picks.scopes.size > 0 || picks.manners.size > 0;

  function lane(scope: Wire.AutostartScope) {
    const mine = entries.filter(entry => entry.scope === scope);
    const segments = tally(mine, FACETS.manners);
    return (
      <div key={scope} className="autostart-lane">
        <button
          className="autostart-lane-head"
          type="button"
          title={`Show only what is started ${SCOPES[scope].moment}`}
          aria-pressed={picks.scopes.has(scope)}
          onClick={() => toggle("scopes", scope)}
        >
          {icon(SCOPES[scope].glyph, 15)}
          <span>{SCOPES[scope].label}</span>
          <b className="num">{mine.length.toLocaleString()}</b>
        </button>
        {mine.length ? (
          <div className="autostart-lane-bar" style={{ "--share": mine.length / largest } as React.CSSProperties}>
            {manners.map(manner => {
              const count = segments.get(manner);
              if (!count) return null;
              const included = (!picks.scopes.size || picks.scopes.has(scope)) && (!picks.manners.size || picks.manners.has(manner));
              const kind = MANNERS[manner];
              return (
                <button
                  key={manner}
                  className={narrowed && !included ? "autostart-segment dimmed" : "autostart-segment"}
                  type="button"
                  data-slot={kind.slot}
                  aria-pressed={narrowed && included}
                  onClick={() => pickCell(scope, manner)}
                  title={`${kind.label}: ${count.toLocaleString()}. ${kind.hint}`}
                  aria-label={`${SCOPES[scope].label}, ${kind.lower}: ${count.toLocaleString()}`}
                  style={{ "--part": count } as React.CSSProperties}
                >
                  <i />
                  <span className="num">{count.toLocaleString()}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="autostart-lane-none dim">Nothing</p>
        )}
      </div>
    );
  }
  return (
    <div className="autostart-cards">
      <section className="autostart-card">
        <span className="overline">In all</span>
        <div className="autostart-headline">
          <strong className="autostart-figure">{entries.filter(entry => entry.enabled).length.toLocaleString()}</strong>
          <span>start on their own</span>
        </div>
        <div className="autostart-facts">
          {Object.entries(STATES).map(
            ([id, words]) =>
              (states.has(id) || picks.states.has(id)) && (
                <button
                  key={id}
                  className="autostart-fact"
                  type="button"
                  data-tone={words.tone}
                  aria-pressed={picks.states.has(id)}
                  onClick={() => toggle("states", id)}
                >
                  {icon(words.glyph, 14)}
                  <span>
                    {(states.get(id) ?? 0).toLocaleString()} {words.label.toLowerCase()}
                  </span>
                  {icon("arrow", 13)}
                </button>
              ),
          )}
        </div>
        {standard > 0 && (
          <button className="link autostart-system-link" type="button" onClick={() => setSystem(!view.system)}>
            {view.system ? "Hide" : "Show"} the {standard.toLocaleString()} standard parts of {systemName(model.platform)}
          </button>
        )}
      </section>
      <section className="autostart-card">
        <span className="overline">When they start</span>
        {scopes.map(lane)}
        <div className="autostart-legend">
          {manners.map(
            manner =>
              (counts.has(manner) || picks.manners.has(manner)) && (
                <button
                  key={manner}
                  className="autostart-key"
                  type="button"
                  data-slot={MANNERS[manner].slot}
                  title={MANNERS[manner].hint}
                  aria-pressed={picks.manners.has(manner)}
                  onClick={() => toggle("manners", manner)}
                >
                  <i />
                  <span>{MANNERS[manner].label}</span>
                  <b className="num">{(counts.get(manner) ?? 0).toLocaleString()}</b>
                </button>
              ),
          )}
        </div>
      </section>
      <section className="autostart-card">
        <span className="overline">Whose they are</span>
        <div className="autostart-meters">
          {owners.map(id => {
            const aside = id === "system" && !view.system;
            return meter(
              id,
              words[id].label,
              words[id].hint,
              whose.get(id) ?? 0,
              ownerMax,
              picks.whose.has(id),
              () => (aside ? setSystem(true, "system") : toggle("whose", id)),
              aside,
              null,
            );
          })}
        </div>
      </section>
      <section className="autostart-card">
        <span className="overline">What kind</span>
        <div className="autostart-meters">
          {Object.entries(KINDS).map(([id, words]) =>
            meter(
              id,
              words.label,
              words.long,
              kinds.get(id) ?? 0,
              kindMax,
              picks.kinds.has(id),
              () => toggle("kinds", id),
              false,
              <span className="autostart-kind-mark" style={{ "--hue": words.hue } as React.CSSProperties}>
                {icon(words.glyph, 13)}
              </span>,
            ),
          )}
        </div>
      </section>
    </div>
  );
}
