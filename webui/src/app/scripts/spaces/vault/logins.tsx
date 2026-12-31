import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { HttpError, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { LOGIN_PLACE, PLACES } from "../../agent_places";
import type { AppContext } from "../../context";
import { Button, Segments } from "../../controls";
import { markStale } from "../../data";
import { useStale } from "../../hooks";
import { iconButton, skeleton } from "../../widgets";
import { plural, titleOf } from "../../words";
import { SearchBar, SearchSummary } from "./login_bar";
import { openLoginEditor } from "./login_editor";
import { loginRow, placeHead } from "./login_list";
import { removeLogin } from "./login_remove";
import { LoginView } from "./login_view";
import { type LoginHit, type VaultData, covered, readVault } from "./logins_read";
import { ToolSections } from "./overview_tools";
import { readMatches, readValue } from "./search_api";
import { SearchFacets } from "./search_facets";
import { brokenNotes, emptyNotice } from "./search_states";
import { type SearchQuery, ADD_PATH, LOAD_PATH, PATH, ROTATE_PATH, blankQuery, bundlePreset, isNarrowed, nameHits, presetOf, termsOf } from "./search_words";
import { useLookup, useRead } from "../../use_read";
import { listRequest, loadProblem } from "./tools_kit";
import { REVEALS, keyOf, kindOf, valueCount } from "./words";

const SEARCH_DELAY_MILLISECONDS = 150;
const RANK: Record<Wire.VaultReveal, number> = { hidden: 0, partial: 1, full: 2 };
const countSecrets = (entries: LoginHit[]) => entries.reduce((total, entry) => total + entry.hits.length, 0);

export function VaultOverview({ context: { activity, tools } }: { context: AppContext }) {
  const [reveal, setReveal] = useState<Wire.VaultReveal>("hidden");
  const [filters, setFilters] = useState(blankQuery);
  const [place, setPlace] = useState("");
  const [selected, select] = useState<string | null>(null);
  const [reader, setReader] = useState(false);
  const [kept, keep] = useState<{ reveal: Wire.VaultReveal; vault: VaultData }>();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const focus = useRef(false);
  const { data, error, loading, refresh } = useRead(
    useCallback(async (signal: AbortSignal) => ({ reveal, vault: await readVault(reveal, signal, true) }), [reveal]),
  );
  useStale(refresh);
  // While a change of how much is shown is being read, the list stays where it is: as it was when more was asked for, and with every value
  // covered at once when less was.
  if (data && data !== kept) keep(data);
  const held = error ? undefined : (data ?? kept);
  const vault = useMemo(() => held && (RANK[held.reveal] <= RANK[reveal] ? held.vault : covered(held.vault)), [held, reveal]);
  const drawn = data ? reveal : "hidden";

  useLayoutEffect(() => {
    const arrive = () => {
      const { term, key, query } = listRequest;
      if (term === null && key === null && query === null) return;
      Object.assign(listRequest, { term: null, key: null, query: null });
      setFilters(query ?? { ...blankQuery(), text: term ?? "" });
      setPlace(query?.place ?? "");
      select(key);
      setReader(Boolean(key));
      focus.current = !key;
      if (input.current && !key) input.current.focus({ preventScroll: true });
    };
    listRequest.arrive = arrive;
    arrive();
    return () => {
      listRequest.arrive = null;
    };
  }, []);
  useLayoutEffect(() => {
    if (!focus.current || !input.current) return;
    input.current.focus({ preventScroll: true });
    focus.current = false;
  }, [vault, filters]);

  const narrowed = isNarrowed(filters);
  const match = useLookup(
    narrowed && vault ? PATH : "",
    useCallback(
      async (_path: string, signal: AbortSignal) => {
        if (!vault) return null;
        const answer = await readMatches(filters, signal);
        if (signal.aborted) return null;
        if (
          Object.keys(answer.versions).length !== vault.files.size ||
          [...vault.files.values()].some(file => answer.versions[file.name] !== file.version)
        ) {
          refresh();
          return null;
        }
        return new Set(answer.ids);
      },
      [vault, filters, refresh],
    ),
    filters.text ? SEARCH_DELAY_MILLISECONDS : 0,
  );
  const terms = useMemo(() => termsOf(filters.text), [filters.text]);
  const found = useMemo(() => {
    if (!vault || (narrowed && !match.data)) return [];
    const entries = vault.logins
      .map(login => ({ login, hits: narrowed ? login.bundles.filter(bundle => match.data?.has(bundle.id)) : login.bundles }))
      .filter(entry => !narrowed || entry.hits.length > 0);
    if (!terms.length) return entries;
    return entries
      .map(entry => ({ ...entry, score: entry.hits.reduce((best, bundle) => Math.max(best, nameHits(bundle, terms)), 0) }))
      .sort((a, b) => b.score - a.score);
  }, [vault, narrowed, terms, match.data]);
  const places = useMemo(() => [...new Set(vault?.logins.map(login => login.source))], [vault]);
  const query = { ...filters, place: places.includes(place) ? place : "" };
  const shown = query.place ? found.filter(({ login }) => login.source === query.place) : found;
  const chosen = shown.find(({ login }) => keyOf(login) === selected) ?? shown[0];
  const secrets = countSecrets(shown);
  // The logins stand under a head for each place while they are in the files' own order; a search by words puts the best match first.
  const grouped = places.length > 1 && !query.place && terms.length === 0;
  const holds = Boolean(vault && vault.bundles.length > 0);
  const ask = () => agentButton(activity, LOGIN_PLACE, { small: true });
  const pick = (saved: { source: string; index: number }) => select(keyOf(saved));
  const adding = state.nodes.get(ADD_PATH);
  const add = () => tools.open(ADD_PATH, { preset: { secrets_source: kindOf(query.place || "user") } });
  const everySecret = () => ({ preset: presetOf(query, secrets > 1, vault!.files) });
  const oneSecret = (bundle: Wire.VaultSearchBundle) => ({ preset: bundlePreset(bundle, vault!.bundles, vault!.files) });
  const change = (given: Partial<SearchQuery>) => {
    if (given.place !== undefined) setPlace(given.place);
    else setFilters({ ...filters, ...given });
  };
  function clear() {
    setFilters(blankQuery());
    setPlace("");
    input.current?.focus({ preventScroll: true });
  }
  function step(move: number, giveFocus: boolean) {
    const index = Math.max(0, Math.min(shown.length - 1, shown.indexOf(chosen) + move));
    if (!shown[index]) return;
    select(keyOf(shown[index].login));
    const row = list.current?.querySelectorAll<HTMLButtonElement>(".prompt-row")[index];
    row?.scrollIntoView({ block: "nearest" });
    if (giveFocus) row?.focus();
  }
  async function read(bundle: Wire.VaultSearchBundle, key: string, signal: AbortSignal) {
    try {
      return await readValue(bundle, key, vault!.files.get(bundle.source)!.version, signal);
    } catch (failure) {
      if (failure instanceof HttpError && (failure.status === 409 || failure.status === 404)) markStale();
      throw failure;
    }
  }

  return (
    <div>
      <header className="view-head">
        <div className="view-title">
          <h1>Vault</h1>
          <p>The logins, keys and tokens StackOps keeps for you, ready to load into a terminal or a program.</p>
        </div>
        <div className="view-actions">
          {agentButton(activity, PLACES.vault)}
          {adding && (
            <Button primary glyph="plus" onClick={add}>
              {titleOf(adding)}
            </Button>
          )}
        </div>
      </header>
      <section className={`panel prompts-panel${loading ? " loading" : ""}`}>
        <header className="panel-head">
          <h2>Logins</h2>
          <span className="count">
            {vault &&
              vault.logins.length > 0 &&
              `${plural(vault.logins.length, "login")} · ${plural(
                vault.logins.reduce((sum, login) => sum + valueCount(login), 0),
                "value",
              )}`}
          </span>
          <span className="spacer" />
          {holds && (
            <div className="panel-quick vault-reveal" data-reveal={reveal} title="How much of every value this page shows">
              <span className="vault-reveal-label">
                {reveal !== "hidden" && icon("eye", 14)}
                {reveal === "hidden" ? "Values" : "Values on screen"}
              </span>
              <Segments options={REVEALS} chosen={reveal} onPick={setReveal} />
            </div>
          )}
          {iconButton("refresh", "Refresh logins", refresh)}
        </header>
        <div className="panel-body">
          {error ? (
            loadProblem(error, { retry: refresh, tools, path: PATH })
          ) : !vault ? (
            skeleton(3, "row")
          ) : (
            <div className="prompts vault">
              {brokenNotes([...vault.files.values()], { activity, tools })}
              {holds && (
                <SearchBar
                  input={input}
                  text={query.text}
                  change={text => change({ text })}
                  clear={clear}
                  step={move => step(move, false)}
                  open={() => chosen && setReader(true)}
                />
              )}
              {holds && (
                <SearchFacets
                  query={query}
                  onChange={change}
                  placeCounts={places.map(name => [name, found.filter(({ login }) => login.source === name).length])}
                  shown={shown.map(({ login, hits }) => ({
                    login_tags: login.tags ?? [],
                    tags: hits.flatMap(bundle => bundle.tags),
                    scopes: hits.flatMap(bundle => bundle.scopes),
                  }))}
                />
              )}
              {(narrowed || query.place) && (
                <SearchSummary
                  narrowed={narrowed}
                  secrets={secrets}
                  total={vault.bundles.length}
                  logins={shown.length}
                  clear={clear}
                  load={() => tools.open(LOAD_PATH, everySecret())}
                />
              )}
              {match.error ? (
                loadProblem(match.error, { retry: match.refresh, tools, path: PATH })
              ) : narrowed && !match.data ? (
                skeleton(3, "row")
              ) : (
                <div className={`prompt-panes${chosen ? "" : " empty"}`} data-pane={reader ? "reader" : "list"}>
                  <div
                    className="prompt-list"
                    ref={list}
                    role="listbox"
                    aria-label="Logins in the vault"
                    onKeyDown={event => {
                      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                      event.preventDefault();
                      step(event.key === "ArrowDown" ? 1 : -1, true);
                    }}
                  >
                    {shown.flatMap((entry, index) => [
                      grouped &&
                        entry.login.source !== shown[index - 1]?.login.source &&
                        placeHead(entry.login.source, shown.filter(other => other.login.source === entry.login.source).length),
                      loginRow(entry.login, {
                        hits: entry.hits,
                        terms,
                        query,
                        narrowed,
                        chosen: entry === chosen,
                        several: places.length > 1 && !grouped && !query.place,
                        read,
                        onPick: () => {
                          select(keyOf(entry.login));
                          setReader(true);
                        },
                      }),
                    ])}
                  </div>
                  {chosen ? (
                    <LoginView
                      key={keyOf(chosen.login) + chosen.login.version}
                      activity={activity}
                      login={chosen.login}
                      reveal={drawn}
                      search={{ terms, query }}
                      hits={narrowed ? chosen.hits.map(bundle => bundle.id) : null}
                      actions={{
                        read,
                        remove: login => removeLogin(login, vault.sources),
                        back: () => setReader(false),
                        load: bundle => tools.open(LOAD_PATH, oneSecret(bundle)),
                        replace: bundle => tools.open(ROTATE_PATH, oneSecret(bundle)),
                        edit: login => openLoginEditor({ login, sources: vault.sources, reveal, ask: ask(), onSaved: pick }),
                      }}
                    />
                  ) : (
                    <div className="prompt-blank">
                      {emptyNotice({ data: vault, query, elsewhere: countSecrets(found), add, showAll: clear, lookEverywhere: () => setPlace("") })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
      {(vault || error) && <ToolSections tools={tools} sources={vault?.sources ?? null} />}
    </div>
  );
}
