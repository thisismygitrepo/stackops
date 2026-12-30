import { type StartupView, type StartupModel, type StartupFacet, type StartupSummary, isNarrowed } from "./model";
import { icon } from "../../../../../scripts/dom";
import { Search, Segments } from "../../../controls";
import { GROUPINGS, KINDS, MANNERS, ORDERS, SCOPES, STATES, systemName, whoseWords } from "./words";

const amount = (count: number) => count.toLocaleString();

// Search, the switch for the standard parts of the system, how the list is laid out, and what it is narrowed to right now. The picture above
// is where a filter is put on; here each one is named and can be taken off. `view` is the page's own: a control changes it and calls `onChange`.
export function StartupToolbar({
  view,
  model,
  matched,
  change,
  setSystem,
  clear,
  toggle,
}: Pick<StartupSummary, "view" | "setSystem" | "toggle"> & {
  model: StartupModel;
  matched: number;
  change(delta: Partial<StartupView>): void;
  clear(): void;
}) {
  const standard = model.entries.filter(entry => entry.stock).length;
  const labels: Record<StartupFacet, Record<string, { label: string; long?: string }>> = {
    scopes: SCOPES,
    manners: MANNERS,
    whose: whoseWords(model.platform),
    kinds: KINDS,
    states: STATES,
  };
  return (
    <div className="autostart-tools">
      <div className="autostart-tools-row">
        <Search label="Find by name, what it runs, who it belongs to" text={view.term} change={term => change({ term })} />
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
            <span>Standard parts of {systemName(model.platform)}</span>
          </button>
        )}
      </div>
      <div className="autostart-tools-row">
        <label className="autostart-pick">
          <span>Group by</span>
          <Segments options={GROUPINGS} chosen={view.group} onPick={group => change({ group })} />
        </label>
        <span className="spacer" />
        <label className="autostart-pick">
          <span>Sort by</span>
          <Segments options={ORDERS} chosen={view.order} onPick={order => change({ order })} />
        </label>
      </div>
      {isNarrowed(view) && (
        <div className="autostart-narrowed">
          <div className="chip-row">
            {(Object.keys(view.picks) as StartupFacet[]).flatMap(facet =>
              [...view.picks[facet]].map(id => (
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
              )),
            )}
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
