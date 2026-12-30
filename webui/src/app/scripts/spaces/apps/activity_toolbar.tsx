import { useMemo, useState } from "react";
import type { AppContext } from "../../context";
import { Button, Search, Segments } from "../../controls";
import { remember } from "../../memory";
import { editFile } from "../../space_kit";
import { ActivityChart } from "./activity_chart";
import { ProjectList } from "./activity_list";
import { narrow, sortRows, type Filters, type Flag, type Model } from "./activity_model";
import { CATALOGS, CATALOG_CHOICES, MY_CATALOG, MY_CATALOG_HASH, REPORT_PATH, SORTS, appCount, type Scope, type Sort } from "./activity_words";

const FLAG_CHIPS = [
  ["installed", "Installed here", "Only the apps that are on this machine"],
  ["offered", "For this system", "Leaves out the apps that cannot be installed on this system"],
] as const;
const CATALOG_NAMES = { both: "Both", library: CATALOGS.library.short, user: CATALOGS.user.short };
const empty = (catalog: Scope): Filters => ({ catalog, term: "", flags: new Set(), bands: new Set() });

type Props = {
  context: AppContext;
  model: Model;
  initial: { catalog: Scope; sort: Sort };
  openApp: (name: string) => void;
};

export function Report({ context, model, initial, openApp }: Props) {
  const [filters, setFilters] = useState(() => empty(initial.catalog));
  const [sort, setSort] = useState(initial.sort);
  const { catalogCounts, flagCounts, bandCounts, rows, longest } = useMemo(() => narrow(model.projects, filters), [model, filters]);
  const sorted = useMemo(() => sortRows(rows, sort), [rows, sort]);
  const options = CATALOG_CHOICES.map((id) => [id, `${CATALOG_NAMES[id]} · ${catalogCounts[id].toLocaleString()}`] as const);
  const all = catalogCounts[filters.catalog];
  const narrowed = Boolean(filters.term.trim()) || filters.flags.size > 0 || filters.bands.size > 0;
  const clear = () => setFilters(empty(filters.catalog));

  function update(catalog: Scope, by: Sort) {
    setFilters({ ...filters, catalog });
    setSort(by);
    remember("apps activity", new Map([["catalog", catalog], ["sort", by]]));
  }

  function toggle(flag: Flag) {
    const flags = new Set(filters.flags);
    if (!flags.delete(flag)) flags.add(flag);
    setFilters({ ...filters, flags });
  }

  function nothing() {
    const mine = model.catalogs.get("user");
    if (filters.catalog !== "user" || catalogCounts.user || !mine) {
      return <div className="notice">
        <h3>No app matches</h3><p>Nothing fits what is typed and the filters that are on.</p>
        <Button small onClick={clear}>Clear filters</Button>
      </div>;
    }
    if (!mine.exists) return <div className="notice">
      <h3>You have no catalog of your own yet</h3><p>Add your own apps to a catalog file, and the ones on GitHub are listed here.</p>
      <a className="btn small" href={MY_CATALOG_HASH}>Set one up</a>
    </div>;
    if (mine.problem || !mine.entries) return <div className={`notice${mine.problem ? " bad" : ""}`}>
      <h3>{mine.problem ? "Your catalog didn't load" : "Your catalog is empty"}</h3>
      <p>{mine.problem || "Add an app to it. If its project is on GitHub, it is listed here."}</p>
      <Button glyph="terminal" small onClick={() => editFile(context.activity, MY_CATALOG)}>Edit my catalog</Button>
    </div>;
    return <div className="notice"><h3>Nothing in your catalog is on GitHub</h3><p>Only an app whose project is on GitHub has a last-commit date.</p></div>;
  }

  return (
    <section className="panel apps-activity-panel">
      <header className="panel-head">
        <h2>Last commit of each project</h2><span className="spacer" />
        <Button glyph="sliders" small title="The report command's own form: the same list as a table, from another catalog file if you like"
          onClick={() => context.tools.open(REPORT_PATH, { plain: true })}>All options</Button>
      </header>
      <div className="panel-body">
        <div className="apps-activity-scope">
          <Segments options={options} chosen={filters.catalog} onPick={(catalog) => update(catalog, sort)} />
          <div className="chip-row">
            {FLAG_CHIPS.map(([flag, label, title]) => <button key={flag} className="chip-button" type="button" title={title}
              aria-pressed={filters.flags.has(flag)} onClick={() => toggle(flag)}><span>{label}</span><b>{flagCounts[flag].toLocaleString()}</b></button>)}
          </div>
          <span className="spacer" />
          <Search label="Find by name, project or description" text={filters.term} change={(term) => setFilters({ ...filters, term })} />
        </div>
        {all > 0 && <>
          <ActivityChart bands={filters.bands} counts={bandCounts} change={(bands) => setFilters({ ...filters, bands })} />
          <div className="apps-activity-order">
            <span className="count">{rows.length === all ? appCount(all) : `${rows.length.toLocaleString()} of ${appCount(all)}`}</span>
            {narrowed && <button className="link" type="button" onClick={clear}>Clear filters</button>}
            <span className="spacer" />
            <Segments options={SORTS} chosen={sort} onPick={(next) => update(filters.catalog, next)} />
          </div>
        </>}
        {sorted.length ? <ProjectList projects={sorted} longest={longest} onOpen={openApp} /> : <div className="apps-activity-empty">{nothing()}</div>}
      </div>
    </section>
  );
}
