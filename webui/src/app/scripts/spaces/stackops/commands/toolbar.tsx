import { type BrowseState, type BrowseModel, type BrowseFlag, isNarrowed } from "./model";

import { Segments, Search } from "../../../controls";
import { chip } from "../explorer";
import { plural } from "../../../words";
import { button } from "../../../widgets";
import { ARRANGEMENTS } from "./words";

const FLAGS: [BrowseFlag, string, (totals: BrowseModel["totals"]) => number][] = [
  ["page", "Shown on a page", totals => totals.onPages],
  ["toolbox", "Only in the Toolbox", totals => totals.commands - totals.onPages],
  ["plain", "Runs without input", totals => totals.plain],
  ["absent", "Not on this install", totals => totals.absent],
];

// What narrows and arranges the list: the search box, how the rows are arranged, the button that opens or closes the whole tree, and the
// chips for the top-level collections and for a command's properties. `state` is the page's own: this reads it to paint and changes it.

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
  const total = model.totals.commands;
  return (
    <div className="stackops-commands-toolbar">
      <div className="table-bar">
        <Search label="Search names, descriptions and options" text={state.query} change={query => update({ query })} />
        <Segments options={ARRANGEMENTS} chosen={arrangement} onPick={value => update({ arrangement: value })} />
        {arrangement === "tree" &&
          !narrowed &&
          button({
            label: state.level === Infinity ? "Close all" : "Open all",
            glyph: state.level === Infinity ? "up" : "down",
            small: true,
            title: state.level === Infinity ? "Closes every collection" : "Opens every collection, so every command is in the list",
            onclick: () => update({ level: state.level === Infinity ? 1 : Infinity, toggled: new Map() }),
          })}
        <span className="spacer" />
        <span className="count">
          {shown !== total && shown.toLocaleString() + " of "}
          {plural(total, "command")}
        </span>
        {narrowed && (
          <button className="link" type="button" onClick={reset}>
            Show everything
          </button>
        )}
      </div>
      <div className="chip-row stackops-commands-chips">
        {model.tops.filter(row => row.commands > 1).map(row => chip(row.path, row.title, row.commands, filters.tops, tops => change({ tops })))}
        <i className="stackops-commands-chip-gap" />
        {FLAGS.filter(([key, , amount]) => amount(model.totals) > 0 && (model.known || key !== "plain")).map(([key, label, amount]) =>
          chip(key, label, amount(model.totals), filters.flags, flags => change({ flags })),
        )}
      </div>
    </div>
  );
}
