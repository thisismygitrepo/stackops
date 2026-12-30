import { useState, Children } from "react";
import { Search, Segments } from "../../controls";
import { useRead } from "../../use_read";
import { readRuns } from "./tools_api";
import { notice, skeleton, button, glyphTile, pill } from "../../widgets";
import type * as Wire from "../../../../api/contracts";
import { plural } from "../../words";
import { countsLine, RUN_STATES, runTiming, scopeTitle } from "./words";

const SCOPE_GLYPHS = { all: "shield", apps: "apps", path: "report" };
const STATE_HUES: Record<string, number> = { good: 155, warn: 35, bad: 345, accent: 252, "": 220 };
const NEWEST = "newest";

// The saved scans as a list to choose one from, never an ID to type. The chosen scan stands on a line of its own with "Change" beside it; the
// list opens with a search over app names and dates, a filter, and a sort. `fit` is what the tool cares about in a scan:
// `{ label, accepts(run), note(run), sort: [label, compare] }`. It names the filter, puts a word on each row, and offers a second order.
export interface RunFilter {
  label: string;
  accepts(run: Wire.RunChoice): boolean;
  note(run: Wire.RunChoice): string;
  sort: [string, (first: Wire.RunChoice, second: Wire.RunChoice) => number];
}

export function RunPicker({
  runs,
  picked,
  fit,
  onPick,
}: {
  runs: Wire.RunChoice[];
  picked: string | null;
  fit: RunFilter;
  onPick(id: string): void;
}) {
  const [open, show] = useState(picked === null);
  const [only, filter] = useState(false);
  const [query, search] = useState("");
  const [order, sort] = useState<typeof NEWEST | "fit">(NEWEST);
  const term = query.trim().toLowerCase();
  const fitting = runs.filter(fit.accepts).length;
  const chips = (
    [
      [false, "Every scan", runs.length],
      [true, fit.label, fitting],
    ] as const
  ).map(([value, label, count]) => (
    <button key={label} className="chip-button" type="button" aria-pressed={value === only} onClick={() => filter(value)}>
      <span>{label}</span>
      <b>{count}</b>
    </button>
  ));
  const words = (run: Wire.RunChoice) =>
    `${scopeTitle(run)} ${run.apps.join(" ")} ${new Date(run.started_at).toLocaleDateString()} ${new Date(run.started_at).toLocaleDateString([], { month: "long" })} ${RUN_STATES[run.status][0]}`.toLowerCase();

  function runLine(run: Wire.RunChoice) {
    const [label, tone] = RUN_STATES[run.status];
    return Children.toArray([
      glyphTile(SCOPE_GLYPHS[run.scope], STATE_HUES[tone], 36),
      <span className="sec-runs-text">
        <strong>{scopeTitle(run)}</strong>
        <span
          title={new Date(run.started_at).toLocaleString()}
        >{`${runTiming(run)} · ${plural(run.targets, "file")} · ${countsLine(run.counts)}`}</span>
      </span>,
      fit.note(run) && <span className={`sec-runs-note${fit.accepts(run) ? " fits" : ""}`}>{fit.note(run)}</span>,
      pill(label, tone),
    ]);
  }

  const run = runs.find(candidate => candidate.run_id === picked);
  if (!open && run)
    return (
      <div className="sec-runs">
        <div className="sec-runs-chosen">
          {runLine(run)}
          {runs.length > 1 && button({ label: "Change", small: true, onclick: () => show(true) })}
        </div>
      </div>
    );
  const found = runs.filter(item => (!only || fit.accepts(item)) && words(item).includes(term));
  if (order !== NEWEST) found.sort(fit.sort[1]);
  return (
    <div className="sec-runs">
      <div className="sec-runs-bar">
        <div className="chip-row">{chips}</div>
        <span className="spacer" />
        <Segments
          options={[
            [NEWEST, "Newest first"],
            ["fit", fit.sort[0]],
          ]}
          chosen={order}
          onPick={sort}
        />
        <Search label="Find a scan by app or date" text={query} change={search} />
      </div>
      <ul className="sec-runs-list">
        {found.length ? (
          found.map(item => (
            <li key={item.run_id}>
              <button
                className="sec-runs-row"
                type="button"
                aria-pressed={item.run_id === picked}
                onClick={() => {
                  show(false);
                  onPick(item.run_id);
                }}
              >
                <i className="sec-dot" />
                {runLine(item)}
              </button>
            </li>
          ))
        ) : (
          <li className="sec-runs-none">{term ? "No scan matches that." : "No scan is in this group."}</li>
        )}
      </ul>
    </div>
  );
}

export function useScans(requested: string, prefer?: RunFilter) {
  const { data, error, refresh } = useRead(readRuns);
  const runs = data?.runs ?? [];
  const asked = runs.find(item => item.run_id === requested);
  const first = asked ?? (prefer && runs.find(prefer.accepts)) ?? runs[0];
  const [chosen, choose] = useState<string>();
  const current = chosen ?? first?.run_id ?? "";
  const pending =
    !data &&
    (error
      ? notice({
          glyph: "alert",
          tone: "bad",
          title: "The saved scans didn't load",
          body: error.message,
          action: button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh }),
        })
      : skeleton(4, "row"));
  const warning = data && requested && !asked && !chosen && "The scan this was opened for is no longer saved, so another one is shown.";
  return { data, runs, current, choose, pending, warning };
}
