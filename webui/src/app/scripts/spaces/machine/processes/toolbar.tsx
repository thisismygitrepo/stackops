import { type ProcessFilters, isNarrowed, type tally } from "./model";
import { icon } from "../../../../../scripts/dom";
import { Search, Segments } from "../../../controls";
import { toggled } from "../../read";
import { statusOf } from "./words";

const FLAG_CHIPS = [
  ["cpu", "Heavy on CPU", "Using a tenth of a processor core or more"],
  ["memory", "Heavy on memory", "Using 500 MB of memory or more"],
  ["ports", "Listening on a port", "Waiting for connections on a network port"],
  ["apps", "Apps and tools", "Leaves out the parts of the operating system"],
] as const;

type Mode = "tree" | "list";
type Props = {
  filters: ProcessFilters;
  mode: Mode;
  counts: ReturnType<typeof tally>;
  matched: number;
  change(delta: Partial<ProcessFilters>): void;
  setMode(value: Mode): void;
  reset(): void;
};

export function Toolbar({ filters, mode, counts, matched, change, setMode, reset }: Props) {
  // Only the states worth a filter are offered: a paused or an ended process. Nearly everything else is running or waiting.
  const listed = new Map(counts.statuses.filter(([status]) => statusOf(status).tone === "held" || statusOf(status).tone === "ended"));
  if (filters.status && !listed.has(filters.status)) listed.set(filters.status, counts.statuses.find(([status]) => status === filters.status)?.[1] ?? 0);
  return (
    <div className="procs-tools">
      <div className="procs-tools-row">
        <Segments
          options={
            [
              ["all", "Everyone's · " + counts.all.toLocaleString()],
              ["mine", "Mine · " + counts.mine.toLocaleString()],
            ] as const
          }
          chosen={filters.scope}
          onPick={scope => change({ scope })}
        />
        <Segments
          options={
            [
              ["list", "List"],
              ["tree", "Tree"],
            ] as const
          }
          chosen={mode}
          onPick={setMode}
        />
        <span className="spacer" />
        <Search label="Find by name, command, ID, port or user" text={filters.term} change={term => change({ term })} />
      </div>
      {filters.given.length > 0 && (
        <div className="procs-given">
          <span className="dim">Showing only</span>
          {filters.given.map(condition => (
            <button
              key={condition.name}
              className="chip-button"
              type="button"
              aria-pressed="true"
              title="Take this filter off"
              onClick={() => change({ given: filters.given.filter(item => item !== condition) })}
            >
              <span>{condition.label}</span>
              {icon("close", 12)}
            </button>
          ))}
        </div>
      )}
      <div className="procs-tools-row procs-chips">
        <div className="chip-row">
          {FLAG_CHIPS.map(([flag, label, title]) => (
            <button
              key={flag}
              className="chip-button"
              type="button"
              title={title}
              aria-pressed={filters.flags.has(flag)}
              onClick={() => change({ flags: toggled(filters.flags, flag) })}
            >
              <span>{label}</span>
              <b>{counts.flags[flag].toLocaleString()}</b>
            </button>
          ))}
        </div>
        <div className="chip-row">
          {[...listed].map(([status, count]) => (
            <button
              key={status}
              className="chip-button"
              type="button"
              title={statusOf(status).hint}
              aria-pressed={filters.status === status}
              onClick={() => change({ status: filters.status === status ? "" : status })}
            >
              <span>{statusOf(status).label}</span>
              <b>{count.toLocaleString()}</b>
            </button>
          ))}
        </div>
        {isNarrowed(filters) && (
          <span className="procs-narrowed">
            <span className="dim">
              {matched.toLocaleString()} {matched === 1 ? "fits" : "fit"}
            </span>
            <button className="link" type="button" onClick={reset}>
              Clear filters
            </button>
          </span>
        )}
      </div>
    </div>
  );
}
