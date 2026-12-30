import { type BrowseState, type BrowseModel, type BrowseEntry, buildModel, chartPoints, isNarrowed, visibleRows } from "./model";
import { API, AREA, LANDINGS, PROGRAM, TABS, nodeAddress, tabAddress } from "./words";
import type * as Wire from "../../../../../api/contracts";
import { useState, useMemo, useDeferredValue } from "react";
import type { PageProps } from "../../../Panel";
import { Segments } from "../../../controls";
import { button, notice, callout } from "../../../widgets";
import { plural } from "../../../words";
import { partHead } from "../kit";
import { go } from "../words";
import { explorerTools, useExplorer, useReveal, Facts, fact } from "../explorer";
import { Chart } from "../commands/chart";
import { Detail } from "./detail";
import { Exports } from "./exports";
import { Toolbar } from "./toolbar";
import { renderRows } from "./tree";

export const { open, useVisit } = explorerTools(LANDINGS, tabAddress);
type Visit = ReturnType<typeof useVisit>;

export function Page({ context, rest }: PageProps) {
  const visit = useVisit();
  const { value: view, error: failure, reload } = useExplorer<Wire.CommandsView>(API);
  const model = useMemo(() => buildModel(view ?? null), [view]);

  return <Explorer key={visit?.id} context={context} rest={rest} visit={visit} model={model} view={view} failure={failure} reload={reload} />;
}
function Explorer({
  context,
  rest,
  visit,
  model,
  view,
  failure,
  reload,
}: PageProps & { visit: Visit; model: BrowseModel; view?: Wire.CommandsView; failure: string; reload(): void }) {
  const [state, setState] = useState<BrowseState>(() => ({
    filters: { terms: [], tops: new Set(), flags: new Set() },
    arrangement: "tree",
    level: 1,
    toggled: new Map(),
    query: visit?.part === "search" ? (visit.preset.query ?? "") : "",
  }));
  const target = visit?.tab === "export" ? visit.part : "";
  const tab = TABS.find(([id]) => id === rest[0])?.[0] ?? "browse";
  const [previous, remember] = useState("");
  const wanted = rest.slice(1).join(" ");
  const picked = tab === "browse" ? (model.byPath.has(wanted) ? wanted : "") : previous;
  const row = model.byPath.get(picked);
  const { tabs, list } = useReveal(tab === "browse" ? picked : "", visit?.part === "search" && tab === "browse");
  function update(change: Partial<BrowseState>) {
    setState(old => ({ ...old, ...change }));
  }
  function reset() {
    update({ query: "", filters: { terms: [], tops: new Set(), flags: new Set() } });
  }
  if (picked !== previous) {
    remember(picked);
    const toggled = new Map(state.toggled);
    if (row && !row.isCommand) toggled.set(row.path, true);
    for (let parent = row?.parent; parent; parent = parent.parent) toggled.set(parent.path, true);
    update({ toggled });
  }
  const deferred = useDeferredValue(state.query);
  const terms = useMemo(() => deferred.toLowerCase().split(/\s+/).filter(Boolean), [deferred]);
  const filters = useMemo(() => ({ ...state.filters, terms }), [state.filters, terms]);
  const narrowed = isNarrowed(filters);
  const isOpen = (row: BrowseEntry) => state.toggled.get(row.path) ?? row.depth < state.level;
  const items = useMemo(
    () => (tab === "browse" ? visibleRows(model, filters, { arrangement: state.arrangement, isOpen }) : []),
    [model, tab, state.arrangement, filters, state.toggled, state.level],
  );
  const shown = narrowed || state.arrangement !== "tree" ? items.filter(item => item.row.isCommand && !item.held).length : model.totals.commands;

  const rows = useMemo(
    () =>
      renderRows(items, {
        narrowed,
        term: terms[0] ?? "",
        picked,
        isOpen,
        tree: state.arrangement === "tree",
        arrangement: state.arrangement,
        onToggle: row => update({ toggled: new Map(state.toggled).set(row.path, !isOpen(row)) }),
      }),
    [items, picked],
  );
  const data = useMemo(() => (tab === "chart" ? chartPoints(model, PROGRAM) : null), [model, tab]);
  function describePoint(id: string) {
    const row = model.byPath.get(id);
    if (!row)
      return [
        <h3>Every command</h3>,
        <p>{`${plural(model.totals.commands, "command")} in ${plural(model.totals.collections, "collection")}.`}</p>,
        <p className="dim">Point at a block to read about it here.</p>,
      ];
    return [
      <span className="stackops-explore-glyph">{row.node.icon || (row.isCommand ? "▫️" : "🗂️")}</span>,
      <h3>{row.title}</h3>,
      <p>{row.blurb}</p>,
      <code>{`${PROGRAM} ${row.path}`}</code>,
      !row.isCommand && <p className="dim">{`${plural(row.commands, "command")} inside.`}</p>,
      <a className="btn small" href={nodeAddress(row.path)}>
        <span>Read about it</span>
      </a>,
    ];
  }

  function summary() {
    const { totals } = model;
    return (
      <>
        {" "}
        <Facts>
          {fact(totals.commands, "commands", "Every command of the command line")}
          {fact(totals.collections, "collections", "The groups the commands are kept in, at every level")}
          {fact(
            view ? totals.options : "—",
            "options",
            view ? `About ${Math.round(totals.options / totals.commands)} a command` : failure ? "They could not be read" : "They are being read",
          )}
          {fact(totals.onPages, "shown on a page", `The other ${totals.commands - totals.onPages} are only in the Toolbox`)}
          {fact(view ? totals.plain : "—", "run without input", "Nothing has to be typed for them")}
        </Facts>
        <div className="stackops-commands-remarks">
          {failure &&
            callout({
              tone: "warn",
              title: "The options could not be read",
              text: `The list is complete, but the search only covers names and descriptions until they are. ${failure}`,
              extra: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => reload() }),
            })}
          {view &&
            totals.absent > 0 &&
            callout({
              tone: "",
              title: "This copy of StackOps is installed as a package",
              text: `${plural(totals.absent, "command")} of the list are only there when StackOps runs from its source folder. They are marked, and typing one here gives an error.`,
            })}
        </div>
      </>
    );
  }
  const [exported, setExported] = useState(false);
  if (tab === "export" && !exported) setExported(true);
  return (
    <div className={"stackops-commands" + (tab === "browse" && picked ? " has-pick" : "")}>
      {partHead({ title: AREA.title, lede: AREA.blurb })}
      <div ref={tabs} className="table-bar stackops-explore-tabs">
        <Segments options={TABS} chosen={tab} onPick={id => go(id === "browse" && picked ? nodeAddress(picked) : tabAddress(id))} />
      </div>

      {tab === "browse" && (
        <div className="stackops-commands-browse">
          {summary()}
          <Toolbar state={{ ...state, filters }} update={update} reset={reset} shown={shown} model={model} />
          <div className="stackops-commands-panes">
            <div ref={list} className="stackops-commands-list">
              {items.length
                ? rows
                : notice({
                    glyph: "search",
                    title: "No command matches",
                    body: "Nothing fits what is typed and the filters that are on.",
                    action: button({ label: "Show everything", small: true, onclick: () => reset() }),
                  })}
            </div>
            <Detail row={row} model={model} sourceFolder={view?.source_folder ?? null} tools={context.tools} activity={context.activity} />
          </div>
        </div>
      )}
      {data && (
        <div className="stackops-commands-chart">
          {
            <p className="stackops-explore-lede">
              <span>
                {
                  "Every collection and command, sized by how many commands it holds. Press a collection to look inside it, its centre or the bar above to come back out, and a command to read about it. "
                }
              </span>
              <a className="link" href={tabAddress("export")}>
                Save it as a file
              </a>
            </p>
          }
          <Chart data={data} describe={describePoint} initial={visit?.preset.view} onPick={value => go(nodeAddress(value))} />
        </div>
      )}
      {exported && (
        <div hidden={tab !== "export"}>
          <Exports
            part={tab === "export" ? target : ""}
            preset={visit?.preset ?? {}}
            activity={context.activity}
            tools={context.tools}
            model={model}
            programs={view?.programs ?? { uv: true, dot: true, uv_path: "", uv_installer: "" }}
          />
        </div>
      )}
    </div>
  );
}
