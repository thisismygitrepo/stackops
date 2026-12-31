import { useEffect, useMemo, useRef, useState } from "react";
import type { SoftwareApp, SoftwareCatalog, SoftwareCategory } from "../../../../api/contracts";
import { Icon, toast } from "../../../../scripts/dom";
import { on } from "../../../../scripts/state";
import type { Activity } from "../../activity";
import { Button } from "../../controls";
import { software } from "../../data";
import { confirmAction } from "../../overlays";
import { editButton } from "../../space_kit";
import { plural } from "../../words";
import { bundleTitle, inStatus, inTopic, NO_FILTERS, searchIndex, StatusPicker, TopicPickers } from "../app_filters";
import { MY_CATALOG } from "./activity_words";
import { Card } from "./card";
import { CatalogProblem, type Problem } from "./catalog_problem";
import type { Picked } from "./selection";

const LINK_PATTERN = /^https?:\/\/[^\s,]+$/;
type Props = {
  activity: Activity;
  rest: string[];
  refresh: number;
  picked: Picked;
  toggle: (app: SoftwareApp) => void;
  selectAll: (apps: SoftwareApp[]) => void;
  start: (title: string, args: string[]) => Promise<unknown>;
  openDetail: (app: SoftwareApp, categories: SoftwareCategory[]) => Promise<void>;
};

export function Browse({ activity, rest, refresh, picked, toggle, selectAll, start, openDetail }: Props) {
  const [catalog, setCatalog] = useState<SoftwareCatalog>();
  const [problem, setProblem] = useState<Problem>();
  const [attempt, retry] = useState(0);
  const [term, setTerm] = useState("");
  const [chosen, setFilters] = useState(NO_FILTERS);
  // "Selected" shows only while something is selected: once the selection is installed or cleared, the whole list is back.
  const filters = useMemo(() => (chosen.status === "picked" && !picked.size ? { ...chosen, status: "all" as const } : chosen), [chosen, picked.size]);
  const matches = useMemo(() => searchIndex(catalog), [catalog]);
  const link = LINK_PATTERN.test(term.trim()) ? term.trim() : "";
  const pool = useMemo(() => (catalog ? matches(term).filter(inTopic(catalog, filters)) : []), [catalog, filters, matches, term]);
  const found = useMemo(() => pool.filter(inStatus(filters.status, picked)), [filters.status, picked, pool]);
  const bundle = catalog?.bundles.find(candidate => candidate.name === filters.bundle);
  const missing = bundle ? bundle.apps.filter(name => !catalog?.apps.find(app => app.name === name)?.installed).length : 0;
  const narrowed = Boolean(term.trim() || filters.category || filters.bundle) || filters.status !== "all";
  const unpicked = found.filter(app => !picked.has(app.name));

  const seen = useRef(refresh);
  useEffect(() => {
    let revision = 0;
    function load(fresh: boolean) {
      const mine = ++revision;
      software(fresh).then(
        result => {
          if (mine !== revision) return;
          setProblem(undefined);
          setCatalog(result);
        },
        (error: Error) => {
          if (mine !== revision) return;
          setCatalog(undefined);
          setProblem({ message: error.message, file: "status" in error && error.status === 422 });
        },
      );
    }
    // Asked for by hand, the list goes back to its placeholders, so it shows that it is being read again.
    const asked = seen.current !== refresh || attempt > 0;
    seen.current = refresh;
    if (asked) {
      setCatalog(undefined);
      setProblem(undefined);
    }
    load(asked);
    const unsubscribe = on("data-stale", () => load(false));
    return () => {
      unsubscribe();
      revision++;
    };
  }, [attempt, refresh]);

  const previous = useRef<string[] | null>(null);
  useEffect(() => {
    if (!catalog || previous.current === rest) return;
    previous.current = rest;
    const app = catalog.apps.find(candidate => candidate.name === rest[0]);
    if (!app) return;
    history.replaceState(null, "", "#/apps");
    void openDetail(app, catalog.categories);
  }, [catalog, rest, openDetail]);

  async function installLink() {
    const sure = await confirmAction({
      title: "Install from this link?",
      body: `${link} is downloaded and installed on this machine. Only do this for a source you trust.`,
      confirm: "Install",
    });
    if (sure) void start("Install from a link", [link]).then(() => setTerm(""), error => toast(error.message));
  }

  if (problem) return <CatalogProblem activity={activity} problem={problem} retry={() => retry(attempt + 1)} />;
  if (catalog && !catalog.apps.length)
    return (
      <div className="notice">
        <h3>No app in the catalog can be installed on this system</h3>
        <p>Apps you add to your own catalog are listed here.</p>
        {editButton(activity, MY_CATALOG, { label: "Edit my catalog", small: true })}
      </div>
    );
  return (
    <>
      <div className="store-search">
        <label className="search-input">
          <Icon name="search" size={20} />
          <input
            type="search"
            aria-label="Search apps"
            placeholder={catalog ? `Search ${plural(catalog.apps.length, "app")}, or paste a link` : "Search apps"}
            autoComplete="off"
            spellCheck={false}
            autoFocus={matchMedia("(pointer: fine)").matches}
            value={term}
            onChange={event => setTerm(event.target.value)}
            onKeyDown={event => {
              if (event.key !== "Enter" || !term.trim()) return;
              if (link) return void installLink();
              if (!found[0]) return;
              toggle(found[0]);
              setTerm("");
            }}
          />
        </label>
        {catalog ? (
          <TopicPickers catalog={catalog} filters={filters} change={setFilters} />
        ) : (
          <>
            <span className="skeleton combo" />
            <span className="skeleton combo" />
          </>
        )}
      </div>
      <div className="result-row">
            {!catalog ? (
              <span className="skeleton app-filters-wait" />
            ) : (
              !link && <StatusPicker catalog={catalog} filters={filters} change={setFilters} pool={pool} picked={picked} />
            )}
            <span className="spacer" />
            {catalog && !link && <p className="result-count">{plural(found.length, "app")}</p>}
            {narrowed && !link && unpicked.length > 0 && (
              <Button small onClick={() => selectAll(unpicked)}>
                {unpicked.length === found.length ? `Select all ${found.length}` : `Select the other ${unpicked.length}`}
              </Button>
            )}
            {bundle && missing > 0 && (
              <Button
                small
                primary={!picked.size}
                glyph="download"
                title="Installs the apps of this bundle that are not here yet, several at a time."
                onClick={() => start(`Install ${bundleTitle(bundle.name)}`, [bundle.name, "--group"]).catch(error => toast(error.message))}
              >
                Install the {missing} not installed
              </Button>
            )}
          </div>
          <div className="app-grid">
            {!catalog ? (
              Array.from({ length: 16 }, (_, index) => <div key={index} className="skeleton" />)
            ) : link ? (
              <div className="notice">
                <span className="notice-glyph">
                  <Icon name="download" size={22} />
                </span>
                <h3>Install from this link</h3>
                <p>{link}</p>
                <Button glyph="download" primary={!picked.size} onClick={installLink}>
                  Install…
                </Button>
              </div>
            ) : found.length ? (
              found.map((app, index) => (
                <Card
                  key={app.name}
                  app={app}
                  categories={catalog.categories}
                  selected={picked.has(app.name)}
                  first={index === 0 && Boolean(term.trim())}
                  toggle={toggle}
                  openDetail={openDetail}
                />
              ))
            ) : (
              <div className="notice">
                <h3>No app matches</h3>
                <p>{term.trim() ? `Nothing fits “${term.trim()}” with the filters that are on.` : "Nothing fits the filters that are on."}</p>
                <Button
                  small
                  onClick={() => {
                    setTerm("");
                    setFilters(NO_FILTERS);
                  }}
                >
                  Show every app
                </Button>
              </div>
            )}
          </div>
    </>
  );
}
