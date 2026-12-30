import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type KeyboardEvent } from "react";
import type { ScriptCreated, ScriptPlaceView } from "../../../api/contracts";
import { Icon } from "../../../scripts/dom";
import { api, on, state } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import type { AppContext } from "../context";
import { Button, Search, Segments } from "../controls";
import { markStale } from "../data";
import { rise } from "../motion";
import { editFile } from "../space_kit";
import { plural } from "../words";
import { NewScript } from "./scripts/new_script";
import { ScriptRow } from "./scripts/script_row";
import { ScriptReader } from "./scripts/script_view";
import { EVERYWHERE, ONLINE, fileOf, haystackOf, keyOf, placeLabel, runsHere, type Script } from "./scripts/words";

const drafts = new Map<string, string>();
const remembered = { search: "", place: EVERYWHERE, selected: "", everySystem: false };

function useScripts(base: string) {
  const [revision, reload] = useReducer((value: number) => value + 1, 0);
  const [loading, setLoading] = useState(true);
  const [places, setPlaces] = useState<ScriptPlaceView[]>();
  const [problem, setProblem] = useState("");
  const [online, setOnline] = useState<Script[]>([]);
  const [offline, setOffline] = useState("");

  useEffect(() => on("data-stale", reload), []);
  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;
    setLoading(true);
    api.scripts(base, signal).then(
      ({ places }) => {
        if (signal.aborted) return;
        setProblem("");
        setPlaces(places);
        setLoading(false);
        api.onlineScripts(signal).then(
          ({ scripts }) => {
            if (signal.aborted) return;
            setOnline(scripts.map(script => ({ ...script, source: ONLINE, summary: "" })));
            setOffline("");
          },
          (error: Error) => {
            if (signal.aborted) return;
            setOnline([]);
            setOffline(error.message);
          },
        );
      },
      (error: Error) => {
        if (signal.aborted) return;
        setProblem(error.message);
        setLoading(false);
      },
    );
    return () => request.abort();
  }, [base, revision]);

  const entries = useMemo(() => {
    const local = places?.flatMap(place => place.scripts.map(script => ({ ...script, source: place.name }))) ?? [];
    return [...local, ...online].map(script => ({ script, key: keyOf(script), haystack: haystackOf(script), here: runsHere(script) }));
  }, [places, online]);
  return { places, entries, loading, problem, reload, offline };
}

export function Scripts({ context }: { context: AppContext }) {
  const { activity } = context;
  const [search, setSearch] = useState(remembered.search);
  const [place, setPlace] = useState(remembered.place);
  const [selected, setSelected] = useState(remembered.selected);
  const [everySystem, setEverySystem] = useState(remembered.everySystem);
  const [pane, setPane] = useState<"reader" | "list">("list");
  const list = useRef<HTMLDivElement>(null);
  const ask = useMemo(() => agentButton(activity, PLACES.scripts), [activity]);
  const base = state.settings.workingDirectory;
  const { places, entries, loading, problem, reload, offline } = useScripts(base);
  const term = search.trim().toLowerCase();

  useEffect(() => {
    Object.assign(remembered, { search, place, selected, everySystem });
  }, [search, place, selected, everySystem]);

  const { foreign, offered, counts, options } = useMemo(() => {
    const localSystem = entries.filter(entry => entry.here);
    const offered = everySystem ? entries : localSystem;
    const counts = new Map<string, number>();
    for (const { script } of offered) counts.set(script.source, (counts.get(script.source) ?? 0) + 1);
    const options = [
      [EVERYWHERE, `All · ${offered.length}`] as const,
      ...[...counts].map(([source, count]) => [source, `${placeLabel(source)} · ${count}`] as const),
    ];
    return { foreign: entries.length - localSystem.length, offered, counts, options };
  }, [entries, everySystem]);

  const source = counts.has(place) ? place : EVERYWHERE;
  const shown = useMemo(
    () => offered.filter(({ script, haystack }) => (source === EVERYWHERE || source === script.source) && haystack.includes(term)),
    [offered, source, term],
  );
  const current = shown.find(item => item.key === selected) ?? shown[0];

  useEffect(() => {
    if (list.current) rise(list.current);
  }, [Boolean(places)]);
  const back = useCallback(() => setPane("list"), []);
  const pick = useCallback((script: Script) => {
    setSelected(keyOf(script));
    setPane("reader");
  }, []);

  function step(event: KeyboardEvent<HTMLDivElement>) {
    if (!current || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
    event.preventDefault();
    const index = Math.max(0, Math.min(shown.length - 1, shown.indexOf(current) + (event.key === "ArrowDown" ? 1 : -1)));
    const choice = list.current?.children[index];
    setSelected(shown[index].key);
    choice?.scrollIntoView({ block: "nearest" });
    if (choice instanceof HTMLElement && event.currentTarget === list.current) choice.focus();
  }

  function created(made: ScriptCreated) {
    setSearch("");
    if (place !== made.source) setPlace(EVERYWHERE);
    setSelected(keyOf(made));
    markStale();
    void editFile(activity, { title: fileOf(made), kind: "script", path: made.path });
  }

  return (
    <section className="view">
      <header className="view-head">
        <div className="view-title">
          <h1>Scripts</h1>
          <p>Small programs kept to hand: your own, this project's, and the ones StackOps comes with. Pick one to read it, then run it.</p>
        </div>
        <div className="view-actions">
          {ask}
          <NewScript activity={activity} base={base} place={source} places={places ?? []} onCreated={created} />
        </div>
      </header>
      <section className={`panel prompts-panel${loading ? " loading" : ""}`}>
        <header className="panel-head">
          <h2>Scripts</h2>
          <span className="count">{places && !problem && `${plural(offered.length, "script")} from ${plural(counts.size, "place")}`}</span>
          <span className="spacer" />
          <div className="panel-quick">
            {offline && (
              <span className="dim script-unreached" title={offline}>
                The scripts kept online are out of reach
              </span>
            )}
            {foreign > 0 && (
              <button
                className="mini-toggle"
                type="button"
                role="switch"
                aria-checked={everySystem}
                title="Also list scripts written for another operating system"
                onClick={() => setEverySystem(!everySystem)}
              >
                <i className="switch" />
                <span>Other systems · {foreign}</span>
              </button>
            )}
          </div>
          <button type="button" className="icon-btn" title="Refresh scripts" aria-label="Refresh scripts" onClick={reload}>
            <Icon name="refresh" />
          </button>
        </header>
        <div className="panel-body">
          {problem ? (
            <div className="notice bad" role="alert">
              <span className="notice-glyph">
                <Icon name="alert" size={22} />
              </span>
              <h3>This didn't load</h3>
              <p>{problem}</p>
              <Button glyph="refresh" small onClick={reload}>
                Try again
              </Button>
            </div>
          ) : !places ? (
            [0, 1, 2].map(index => <div key={index} className="skeleton row" />)
          ) : (
            <div className="prompts scripts">
              <div
                className="prompt-tools"
                onKeyDown={event => {
                  if (event.target instanceof HTMLInputElement) step(event);
                }}
              >
                <Search label="Search scripts" text={search} change={setSearch} />
                <div className="prompt-places">{counts.size > 1 && <Segments options={options} chosen={source} onPick={setPlace} />}</div>
              </div>
              <div className={current ? "prompt-panes" : "prompt-panes empty"} data-pane={pane}>
                <div ref={list} className="prompt-list" role="listbox" aria-label="Scripts" onKeyDown={step}>
                  {shown.map(({ key, script }) => (
                    <ScriptRow
                      key={key}
                      script={script}
                      chosen={current.key === key}
                      term={term}
                      several={counts.size > 1 && source === EVERYWHERE}
                      onPick={pick}
                    />
                  ))}
                </div>
                {current && (
                  <ScriptReader key={current.script.path} script={current.script} activity={activity} base={base} drafts={drafts} onBack={back} />
                )}
                {!current && (
                  <div className="prompt-blank">
                    <div className="notice">
                      <span className="notice-glyph">
                        <Icon name="search" size={22} />
                      </span>
                      <h3>No script matches</h3>
                      <p>Try a different word, or look in every place.</p>
                      <Button
                        small
                        onClick={() => {
                          setSearch("");
                          setPlace(EVERYWHERE);
                        }}
                      >
                        Show everything
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </section>
  );
}
