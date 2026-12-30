import { type BrowseState, type BrowseModel, type BrowseEntry, buildModel, chartPoints, isNarrowed, visibleRows } from "./model";
import { API, AREA, LANDINGS, TABS, countEntries, entryAddress, kindOf, tabAddress } from "./words";
import type * as Wire from "../../../../../api/contracts";
import { useState, useMemo, useDeferredValue } from "react";
import type { PageProps } from "../../../Panel";
import { Segments } from "../../../controls";
import { button, notice, callout, skeleton } from "../../../widgets";
import { plural } from "../../../words";
import { partHead } from "../kit";
import { go } from "../words";
import { explorerTools, useExplorer, useReveal, Facts, fact } from "../explorer";
import { Chart } from "../commands/chart";
import { Detail } from "./detail";
import { Exports } from "./exports";
import { Toolbar } from "./toolbar";
import { renderRows } from "./list";

const ROW_STEP = 300;
export const { open, useVisit } = explorerTools(LANDINGS, tabAddress);
type Visit = ReturnType<typeof useVisit>;

export function Page({ context, rest }: PageProps) {
  const visit = useVisit();
  const { value: view, error: failure, reload } = useExplorer<Wire.ApiView>(API);
  const model = useMemo(() => (view ? buildModel(view) : null), [view]);
  const again = button({ label: "Try again", glyph: "refresh", small: true, onclick: () => void reload() });
  if (!model || !view)
    return failure
      ? notice({ glyph: "alert", tone: "bad", title: "The Python API list could not be read", body: failure, action: again })
      : skeleton(6, "row");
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
}: PageProps & { visit: Visit; model: BrowseModel; view: Wire.ApiView; failure: string; reload(): void }) {
  const [state, setState] = useState<BrowseState>(() => ({
    filters: { terms: [], tops: new Set(), kinds: new Set(), flags: new Set() },
    arrangement: "module",
    opened: new Set(),
    query: visit?.part === "search" ? (visit.preset.query ?? "") : "",
    limit: ROW_STEP,
  }));
  const [target, setTarget] = useState(visit?.tab === "export" ? visit.part : "");
  const tab = TABS.find(([id]) => id === rest[0])?.[0] ?? "browse";
  const [previous, remember] = useState("");
  const wanted = rest[1] ?? "";
  const picked = tab === "browse" ? (model.byName.has(wanted) ? wanted : "") : previous;
  const row = model.byName.get(picked);
  const { tabs, list } = useReveal(tab === "browse" ? picked : "", visit?.part === "search" && tab === "browse");
  function update(change: Partial<BrowseState>) {
    setState(old => ({ ...old, limit: ROW_STEP, ...change }));
  }
  function reset() {
    update({ query: "", filters: { terms: [], tops: new Set(), flags: new Set(), kinds: new Set() } });
  }
  if (picked !== previous) {
    remember(picked);
    if (row && !row.isModule) update({ opened: new Set(state.opened).add(row.module) });
  }
  const deferred = useDeferredValue(state.query);
  const terms = useMemo(() => deferred.toLowerCase().split(/\s+/).filter(Boolean), [deferred]);
  const filters = useMemo(() => ({ ...state.filters, terms }), [state.filters, terms]);
  const narrowed = isNarrowed(filters);
  const isOpen = (row: BrowseEntry) => state.opened.has(row.name);
  const items = useMemo(
    () => (tab === "browse" ? visibleRows(model, filters, { arrangement: state.arrangement, isOpen }) : []),
    [model, tab, state.arrangement, filters, state.opened],
  );
  const shown = narrowed || state.arrangement === "name" ? items.filter(item => !item.entry.isModule).length : model.counts.entries;
  const limit = Math.max(state.limit, picked ? items.findIndex(item => item.entry.name === picked) + 1 : 0);
  const more = items.length - limit;
  const rows = useMemo(
    () =>
      renderRows(items.slice(0, limit), {
        narrowed,
        term: terms[0] ?? "",
        picked,
        isOpen,
        flat: state.arrangement === "name",
        onToggle: module => {
          const opened = new Set(state.opened);
          if (!opened.delete(module.name)) opened.add(module.name);
          update({ opened, limit });
        },
      }),
    [items, picked, limit],
  );
  const data = useMemo(() => (tab === "chart" ? chartPoints(model) : null), [model, tab]);
  function describePoint(name: string) {
    if (!model) return [];
    const entry = model.byName.get(name);
    if (!entry)
      return [
        <h3>Python API</h3>,
        <p>{`${countEntries(model.counts.entries)} in ${plural(model.counts.modules, "module")}.`}</p>,
        <p className="dim">Point at a block to read about it here.</p>,
      ];
    return [
      <span className="overline">{kindOf(entry).word}</span>,
      <h3>{entry.short}</h3>,
      entry.help && <p>{entry.help}</p>,
      <code>{entry.name}</code>,
      entry.children.length > 0 && <p className="dim">{`${countEntries(entry.leaves)} inside.`}</p>,
      <a className="btn small" href={entryAddress(entry.name)}>
        <span>Read about it</span>
      </a>,
    ];
  }

  function summary() {
    const { counts } = model;
    const behind = view.live && view.shipped ? counts.fresh + view.shipped.gone.length : 0;
    const seeMissing = (
      <button
        className="link"
        type="button"
        onClick={() => update({ query: "", filters: { terms: [], tops: new Set(), kinds: new Set(), flags: new Set(["fresh"]) } })}
      >
        Show them
      </button>
    );
    return (
      <>
        {" "}
        <Facts>
          {fact(counts.entries, "entries", "Classes, functions, methods and constants")}
          {fact(counts.modules, "modules", "The files they are imported from")}
          {fact(counts.kinds.class, "classes")}
          {fact(counts.kinds.function, "functions")}
          {fact(counts.kinds.method, "methods")}
          {fact(counts.kinds.constant, "constants")}
          {fact(counts.pages, "docs pages", "The pages under docs/api that name these modules")}
        </Facts>
        <div className="stackops-api-remarks">
          {!view.live &&
            callout({
              tone: "",
              title: "This copy of StackOps is installed as a package",
              text: "This is the list that was shipped with it. Reading the list afresh from the code and the docs, following the rules for one name, and rewriting the shipped list only work from a source folder.",
            })}
          {view.live &&
            view.shipped &&
            behind > 0 &&
            callout({
              tone: "warn",
              title: "The list shipped with StackOps is behind the code",
              text: `This page reads the code and the docs in ${view.source_folder}. The list inside the package is older. ${countEntries(counts.fresh)} are not in it yet, and ${view.shipped.gone.length.toLocaleString()} names it lists are gone.`,
              extra: (
                <span className="aside">
                  {seeMissing}
                  <a className="link" href={tabAddress("export")} onClick={() => setTarget("shipped")}>
                    Bring the shipped list up to date
                  </a>
                </span>
              ),
            })}
        </div>
      </>
    );
  }
  const [exported, setExported] = useState(false);
  if (tab === "export" && !exported) setExported(true);
  return (
    <div className={"stackops-api" + (tab === "browse" && picked ? " has-pick" : "")}>
      {partHead({ title: AREA.title, lede: AREA.blurb })}
      <div ref={tabs} className="table-bar stackops-explore-tabs">
        <Segments options={TABS} chosen={tab} onPick={id => go(id === "browse" && picked ? entryAddress(picked) : tabAddress(id))} />
      </div>
      {failure &&
        callout({
          tone: "warn",
          title: "The list could not be read again",
          text: "What is shown is from the reading before. " + failure,
          extra: button({ label: "Try again", glyph: "refresh", small: true, onclick: reload }),
        })}
      {tab === "browse" && (
        <div className="stackops-api-browse">
          {summary()}
          <Toolbar state={{ ...state, filters }} update={update} reset={reset} shown={shown} model={model} />
          <div className="stackops-api-panes">
            <div ref={list} className="stackops-api-list">
              {items.length
                ? rows
                : notice({
                    glyph: "search",
                    title: "Nothing in the list matches",
                    body: "Nothing fits what is typed and the filters that are on. The box beside the list says why a name is not in it.",
                    action: button({ label: "Show everything", small: true, onclick: () => reset() }),
                  })}
              {more > 0 && (
                <div className="stackops-api-more">
                  {button({
                    label: more <= ROW_STEP ? "Show the other " + more.toLocaleString() : "Show " + ROW_STEP + " more of " + more.toLocaleString(),
                    glyph: "down",
                    onclick: () => update({ limit: limit + ROW_STEP }),
                  })}
                </div>
              )}
            </div>
            <Detail entry={row} view={view} explain={visit?.part === "explain" ? visit.preset : undefined} />
          </div>
        </div>
      )}
      {data && (
        <div className="stackops-api-chart">
          {
            <p className="stackops-explore-lede">
              <span>
                {
                  "Every package, module, class and function, sized by how much it holds. Press a block to look inside it, its centre or the bar above to come back out, and an entry to read about it. "
                }
              </span>
              <a className="link" href={tabAddress("export")}>
                Save it as a file
              </a>
            </p>
          }
          <Chart data={data} describe={describePoint} initial={visit?.preset.view} onPick={value => go(entryAddress(value))} />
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
            view={view}
            onWritten={reload}
            programs={view.programs}
          />
        </div>
      )}
    </div>
  );
}
