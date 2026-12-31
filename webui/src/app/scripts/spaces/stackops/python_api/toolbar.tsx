import { type BrowseState, type BrowseModel, isNarrowed } from "./model";

import { Segments, Search } from "../../../controls";
import { chip } from "../explorer";
import { plural } from "../../../words";
import { ARRANGEMENTS, KIND_CHIPS, countEntries } from "./words";

export function Toolbar({
  state,
  update,
  model,
  reset,
  shown,
}: {
  state: BrowseState;
  update: (next: Partial<BrowseState>) => void;
  model: BrowseModel;
  reset(): void;
  shown: number;
}) {
  const { filters, arrangement } = state;
  const change = (next: Partial<BrowseState["filters"]>) => update({ filters: { ...filters, ...next } });
  const narrowed = isNarrowed(filters);
  const total = model.counts.entries;
  return (
    <div className="stackops-api-toolbar">
      <div className="table-bar">
        <Search label="Search names, descriptions and files" text={state.query} change={query => update({ query })} />
        <Segments options={ARRANGEMENTS} chosen={arrangement} onPick={value => update({ arrangement: value })} />

        <span className="spacer" />
        <span className="count">
          {shown !== total && shown.toLocaleString() + " of "}
          {countEntries(total)}
          {shown === total && ` in ${plural(model.counts.modules, "module")}`}
        </span>
        {narrowed && (
          <button className="link" type="button" onClick={reset}>
            Show everything
          </button>
        )}
      </div>
      <div className="chip-row stackops-api-chips">
        {model.tops.filter(top => top.count > 1).map(top => chip(top.name, top.name, top.count, filters.tops, tops => change({ tops }), true))}
        <i className="stackops-api-chip-gap" />
        {KIND_CHIPS.filter(([kind]) => model.counts.kinds[kind] > 0).map(([kind, label]) =>
          chip(kind, label, model.counts.kinds[kind], filters.kinds, kinds => change({ kinds })),
        )}
        {model.counts.described > 0 && chip("described", "With a description", model.counts.described, filters.flags, flags => change({ flags }))}
        {model.counts.fresh > 0 && chip("fresh", "Not shipped yet", model.counts.fresh, filters.flags, flags => change({ flags }))}
      </div>
    </div>
  );
}
