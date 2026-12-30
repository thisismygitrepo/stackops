import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { SoftwareApp, SoftwareCatalog, SoftwareCategory } from "../../../../api/contracts";
import { Icon, toast } from "../../../../scripts/dom";
import { on } from "../../../../scripts/state";
import type { Activity } from "../../activity";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import { Combo } from "../../combo";
import { Button } from "../../controls";
import { software } from "../../data";
import { confirmAction } from "../../overlays";
import { editFile } from "../../space_kit";
import { avatar, glyphTile, pill } from "../../widgets";
import { plainText, plural } from "../../words";
import { appFilters, FilterRow } from "../app_filters";
import { MY_CATALOG } from "./activity_words";
import { Avatar } from "./avatar";

const SUGGESTION_LIMIT = 8;
const LINK_PATTERN = /^https?:\/\/[^\s,]+$/;
type Props = {
  activity: Activity;
  rest: string[];
  picked: Set<string>;
  toggle: (name: string) => void;
  selectAll: (apps: SoftwareApp[]) => void;
  start: (title: string, args: string[]) => Promise<unknown>;
  openDetail: (app: SoftwareApp, categories: SoftwareCategory[], picked: boolean) => Promise<void>;
};

function searchIndex(catalog: SoftwareCatalog | undefined) {
  const rows =
    catalog?.apps.map(app => ({
      app,
      name: app.name.toLowerCase(),
      haystack: `${app.name} ${app.summary} ${app.categories.join(" ")}`.toLowerCase(),
    })) ?? [];
  return (text: string) => {
    const terms = text.trim().toLowerCase().split(/\s+/);
    if (!terms[0]) return catalog?.apps ?? [];
    const rank = (name: string) => (name.startsWith(terms[0]) ? 0 : name.includes(terms[0]) ? 1 : 2);
    return rows
      .filter(({ haystack }) => terms.every(term => haystack.includes(term)))
      .sort((left, right) => rank(left.name) - rank(right.name))
      .map(({ app }) => app);
  };
}

const Card = memo(function Card({
  app,
  categories,
  selected,
  toggle,
  openDetail,
}: Pick<Props, "toggle" | "openDetail"> & {
  app: SoftwareApp;
  categories: SoftwareCategory[];
  selected: boolean;
}) {
  const open = () => openDetail(app, categories, selected);
  return (
    <article
      className={`app-card lit${selected ? " picked" : ""}`}
      data-name={app.name}
      tabIndex={0}
      onClick={open}
      onKeyDown={event => {
        if (event.key === "Enter" && event.target === event.currentTarget) void open();
      }}
    >
      <Avatar name={app.name} size={46} />
      <div className="app-text">
        <h3>
          {app.name}
          {app.installed && <i className="installed-dot" title="Installed" />}
        </h3>
        <p>{plainText(app.summary)}</p>
      </div>
      <button
        className="app-add"
        type="button"
        title="Select to install"
        aria-label={`Select ${app.name}`}
        aria-pressed={selected}
        onClick={event => {
          event.stopPropagation();
          toggle(app.name);
        }}
      >
        <Icon name="plus" size={15} />
        <Icon name="check" size={15} />
      </button>
    </article>
  );
});

export function Browse({ activity, rest, picked, toggle, selectAll, start, openDetail }: Props) {
  const [catalog, setCatalog] = useState<SoftwareCatalog>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const [term, setTerm] = useState("");
  const [category, setCategory] = useState("");
  const [filter, pick] = useState("all");
  const options = useMemo(() => (catalog ? appFilters(catalog) : []), [catalog]);
  const active = options.find(option => option.value === filter) ?? options[0];
  const needle = category.trim().toLowerCase();
  const shown = options.filter(option => option === active || option.label.toLowerCase().includes(needle));
  const matches = useMemo(() => searchIndex(catalog), [catalog]);
  const found = useMemo(() => (active ? matches(term).filter(active.accepts) : []), [active, matches, term]);
  const missing = useMemo(
    () => (active?.bundle ? (catalog?.apps.filter(app => active.accepts(app) && !app.installed).length ?? 0) : 0),
    [active, catalog],
  );
  const narrowed = Boolean(term.trim()) || active?.value !== "all";

  useEffect(() => {
    let revision = 0;
    function load() {
      const mine = ++revision;
      software().then(
        result => {
          if (mine !== revision) return;
          setError("");
          setCatalog(result);
        },
        (error: Error) => {
          if (mine !== revision) return;
          setCatalog(undefined);
          setError(error.message);
        },
      );
    }
    load();
    const unsubscribe = on("data-stale", load);
    return () => {
      unsubscribe();
      revision++;
    };
  }, [attempt]);

  const previous = useRef<string[] | null>(null);
  useEffect(() => {
    if (!catalog || previous.current === rest) return;
    previous.current = rest;
    const app = catalog.apps.find(candidate => candidate.name === rest[0]);
    if (!app) return;
    history.replaceState(null, "", "#/apps");
    void openDetail(app, catalog.categories, picked.has(app.name));
  }, [catalog, picked, rest, openDetail]);

  const latest = useRef({ picked, matches });
  useLayoutEffect(() => {
    latest.current = { picked, matches };
  }, [picked, matches]);

  async function installLink(link: string) {
    const sure = await confirmAction({
      title: "Install from this link?",
      body: `${link} is downloaded and installed on this machine. Only do this for a source you trust.`,
      confirm: "Install",
    });
    if (sure) void start("Install from a link", [link]).catch(error => toast(error.message));
  }
  const combo = (
    <Combo
      value={term}
      {...{
        large: true,
        glyph: "search",
        label: "Search apps",
        placeholder: "Search apps — try “git”, “browser”, or “terminal”",
        emptyText: "No app matches that. Try another word.",
        suggest: text => {
          const query = text.trim();
          if (!query) return [];
          if (LINK_PATTERN.test(query))
            return [{ value: query, label: "Install from this link", hint: query, lead: glyphTile("download", 252, 34), fill: false }];
          return latest.current
            .matches(query)
            .slice(0, SUGGESTION_LIMIT)
            .map(app => ({
              value: app.name,
              label: app.name,
              hint: plainText(app.summary),
              lead: avatar(app.name, 34),
              fill: false,
              trail: latest.current.picked.has(app.name) ? (
                pill("Selected", "accent")
              ) : app.installed ? (
                pill("Installed", "good")
              ) : (
                <span className="combo-add">
                  <Icon name="plus" size={14} />
                </span>
              ),
            }));
        },
        onInput: setTerm,
        onPick: ({ value }) => {
          if (LINK_PATTERN.test(value)) void installLink(value);
          else toggle(value);
          setTerm("");
        },
      }}
    />
  );
  return (
    <>
      <div className="store-search">
        {combo}
        <label className="search-input">
          <Icon name="search" size={15} />
          <input
            type="search"
            aria-label="Categories and bundles"
            placeholder="Categories and bundles"
            autoComplete="off"
            spellCheck={false}
            value={category}
            onChange={event => setCategory(event.target.value)}
            onKeyDown={event => {
              const first = shown.find(item => item !== active);
              if (event.key === "Enter" && needle && first) pick(first.value);
            }}
          />
        </label>
      </div>
      {catalog && active && (
        <>
          <FilterRow active={active} shown={shown} pick={pick} term={needle} />
          <div className="result-row">
            <p className="result-count">
              {plural(found.length, "app")} {narrowed ? "found" : "ready to install"}
            </p>
            {narrowed && found.length > 0 && (
              <Button className="ghost" small onClick={() => selectAll(found)}>
                Select all {found.length}
              </Button>
            )}
            {active.bundle && missing > 0 && (
              <Button
                primary
                small
                glyph="download"
                title="Installs the apps of this bundle that are not here yet, several at a time."
                onClick={() => start(`Install ${active.label}`, [active.bundle!, "--group"]).catch(error => toast(error.message))}
              >
                Install bundle · {missing} missing
              </Button>
            )}
          </div>
        </>
      )}
      <div className="app-grid">
        {error ? (
          <div className="notice bad">
            <span className="notice-glyph">
              <Icon name="alert" size={22} />
            </span>
            <h3>The app catalog didn't load</h3>
            <p>{error}</p>
            <div className="dialog-actions">
              <Button glyph="refresh" small onClick={() => retry(attempt + 1)}>
                Try again
              </Button>
              {agentButton(
                activity,
                filePlace(MY_CATALOG, {
                  notes: [`The web UI could not load the app catalog: ${error}`],
                  ideas: ["Fix what is wrong with this file"],
                }),
                { small: true },
              )}
              <Button glyph="terminal" small onClick={() => editFile(activity, MY_CATALOG)}>
                Edit my catalog
              </Button>
            </div>
          </div>
        ) : !catalog ? (
          Array.from({ length: 12 }, (_, index) => <div key={index} className="skeleton card" />)
        ) : found.length ? (
          found.map(app => (
            <Card key={app.name} app={app} categories={catalog.categories} selected={picked.has(app.name)} toggle={toggle} openDetail={openDetail} />
          ))
        ) : (
          <div className="notice">
            <h3>No apps match</h3>
            <p>Try a different word, or clear the filter.</p>
          </div>
        )}
      </div>
    </>
  );
}
