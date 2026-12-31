import type { StartupView, StartupModel, StartupFacet, StartupSummary } from "./model";
import { icon } from "../../../../../scripts/dom";
import { Search, Segments } from "../../../controls";
import { GROUPINGS, KINDS, SCOPES, STATES, systemName } from "./words";

const amount = (count: number) => count.toLocaleString();

// Search, how the list is laid out, the switch for the standard parts of the system, and what another view narrowed the list to, each
// filter named and with a way to take it off. `view` is the page's own: a control changes it through `change`.
export function StartupToolbar({
  view,
  model,
  matched,
  change,
  setSystem,
  clear,
  toggle,
}: Pick<StartupSummary, "view" | "toggle"> & {
  model: StartupModel;
  matched: number;
  change(delta: Partial<StartupView>): void;
  setSystem(on: boolean): void;
  clear(): void;
}) {
  const standard = model.entries.filter(entry => entry.stock).length;
  const labels: Record<StartupFacet, Record<string, { label: string; long?: string }>> = { scopes: SCOPES, kinds: KINDS, states: STATES };
  // What another view narrowed the list to. A state is left out: its count above the list is pressed in, and is where it is taken off.
  const chips = (["scopes", "kinds"] as const).flatMap(facet => [...view.picks[facet]].map(id => [facet, id] as const));
  return (
    <div className="autostart-tools">
      <div className="autostart-tools-row">
        <Search label="Find by name, what it runs, who it belongs to" text={view.term} change={term => change({ term })} />
        <label className="autostart-pick">
          <span>Group by</span>
          <Segments options={GROUPINGS} chosen={view.group} onPick={group => change({ group })} />
        </label>
        <span className="spacer" />
        {standard > 0 && (
          <button
            className="mini-toggle"
            type="button"
            role="switch"
            aria-checked={view.system}
            onClick={() => setSystem(!view.system)}
            title={`Also list the ${amount(standard)} services that come with ${systemName(model.platform)}`}
          >
            <i className="switch" />
            <span>
              Show the {amount(standard)} parts of {systemName(model.platform)}
            </span>
          </button>
        )}
      </div>
      {chips.length > 0 && (
        <div className="autostart-narrowed">
          <div className="chip-row">
            {chips.map(([facet, id]) => (
              <button
                key={facet + id}
                className="chip-button autostart-chip"
                type="button"
                aria-pressed="true"
                title="Take this filter off"
                onClick={() => toggle(facet, id)}
              >
                <span>{labels[facet][id].long ?? labels[facet][id].label}</span>
                {icon("close", 12)}
              </button>
            ))}
          </div>
          <span className="dim">
            {amount(matched)} {matched === 1 ? "fits" : "fit"}
          </span>
          <button className="link" type="button" onClick={clear}>
            Clear filters
          </button>
        </div>
      )}
    </div>
  );
}
