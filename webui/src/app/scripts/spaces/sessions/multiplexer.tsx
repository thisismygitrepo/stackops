import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type * as W from "../../../../api/contracts";
import { asError, HttpError, request, state } from "../../../../scripts/state";
import "../../../styles/terminal_multiplexer.css";
import { icon, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import { markStale } from "../../data";
import { replay, rise } from "../../motion";
import type { PageProps } from "../../Panel";
import { backLink, editButton, refreshButton } from "../../space_kit";
import { notice, sectionHead, skeleton } from "../../widgets";
import { plural, titleOf } from "../../words";
import { MultiplexerCard } from "./multiplexer/card";
import { DefaultTile } from "./multiplexer/defaults";
import { ADDRESS, API, LEDE, PATH, ROLES, ROLE_IDS, isReady, standingOf, wordsOf } from "./multiplexer/words";
import { restartOffer } from "../../server_restart";
import { useAbsent } from "./absent";
import { failure, readFailure } from "./failure";
import { toolArrival } from "../arrival";
import { usePageRead } from "../read";

const RANKS: Record<string, number> = { ready: 0, problem: 1, missing: 2, unsupported: 3 };
const MEMORY = "sessions multiplexer";
// How many cards share a row where there is room for three, so that no row is left with a hole beside it.
const perRow = (count: number) => (count <= 2 || count === 4 ? 2 : 3);
const SETTINGS = { title: "the StackOps settings", kind: "config" };
const { open, useArrival } = toolArrival(ADDRESS);
export { open };
const read = (signal: AbortSignal) => request<W.MultiplexerOverview>("GET", API, undefined, signal);

export function Page({ context: { activity }, rest }: PageProps) {
  const { platform } = state.boot;
  const arrival = useArrival();
  const [dismissed, setDismissed] = useState<typeof arrival>();
  const marked = arrival !== dismissed && arrival ? arrival.preset : {};
  const { data: overview, loading, error, refresh } = usePageRead(read);
  const [running, setRunning] = useState<Record<string, W.RunningView>>({});
  const [saving, setSaving] = useState<string>();
  const { all, control } = useAbsent(MEMORY);
  const defaults = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const spot = rest[0];
  const ready = !!overview;

  useEffect(() => {
    if (!overview) return;
    const controller = new AbortController();
    const { signal } = controller;
    for (const { name } of overview.multiplexers.filter(isReady)) {
      void request<W.RunningView>("GET", `${API}/sessions?name=${encodeURIComponent(name)}`, undefined, signal)
        .catch((error: Error) => ({ name, count: null, names: [], problem: error.message }))
        .then(info => {
          if (!signal.aborted) setRunning(previous => ({ ...previous, [name]: info }));
        });
    }
    return () => controller.abort();
  }, [overview]);

  useLayoutEffect(() => {
    if (ready && grid.current) rise(grid.current);
  }, [ready]);
  useLayoutEffect(() => {
    if (!ready) return;
    const tile = defaults.current?.children[ROLE_IDS.findIndex(id => id === spot)];
    if (tile instanceof HTMLElement) {
      tile.scrollIntoView({ block: "nearest" });
      replay(tile, "spot");
      tile.querySelector<HTMLButtonElement>(".mux-pick:enabled")?.focus({ preventScroll: true });
    }
    grid.current?.querySelector<HTMLButtonElement>(".mux-pick.suggested")?.focus();
  }, [ready, spot, arrival]);

  async function pick(role: W.MultiplexerRole, name: string) {
    if (saving || !overview) return;
    const before = overview[role].name;
    setSaving(role + name);
    try {
      await request("PUT", `${API}/default`, { role, name });
      setDismissed(arrival);
      grid.current?.querySelector<HTMLElement>(`[data-name="${CSS.escape(name)}"]`)?.focus({ preventScroll: true });
      const left = role === "session" && before !== name ? (running[before]?.count ?? 0) : 0;
      const kept = left > 0 ? ` The ${plural(left, "session")} in ${wordsOf(before).title} ${left === 1 ? "keeps" : "keep"} running there.` : "";
      const told =
        before === name
          ? `${wordsOf(name).title} is now your choice for ${ROLES[role].label.toLowerCase()}.`
          : ROLES[role].saved(wordsOf(name).title);
      toast(told + kept, "info");
      markStale();
    } catch (cause) {
      toast(asError(cause).message);
    } finally {
      setSaving(undefined);
    }
  }

  const unreadable = error instanceof HttpError && error.status === 422;
  // One that cannot run on this system is not shown at all, and one that is not installed only when asked for, or when none is installed.
  const usable = (overview?.multiplexers ?? []).filter(item => item.supported);
  const installed = usable.filter(item => item.installed);
  const absent = usable.length - installed.length;
  const shown = all || !installed.length ? usable : installed;
  const usableNow = usable.filter(isReady).length;
  const rank = (item: W.MultiplexerView) => RANKS[standingOf(item, platform).id];
  const first = usable.find(item => item.name === overview?.session.fallback && item.in_catalog) ?? usable.find(item => item.in_catalog);
  const install = first && (
    <a className="btn primary" href={standingOf(first, platform).href}>
      {icon("download", 16)}
      <span>Install {wordsOf(first.name).title}</span>
    </a>
  );
  return (
    <div className={loading ? "mux loading" : "mux"}>
      <header className="view-head">
        <div className="view-title">
          {backLink("#/sessions", "Sessions")}
          <h1>{titleOf(state.nodes.get(PATH)!)}</h1>
          <p>{LEDE}</p>
        </div>
        <div className="view-actions">
          {agentButton(
            activity,
            unreadable
              ? filePlace(SETTINGS, { notes: [`The web UI could not read this file: ${error.message}`], ideas: ["Fix what is wrong with this file"] })
              : { commands: [PATH] },
          )}
          {refreshButton(refresh)}
        </div>
      </header>
      {error ? (
        failure({
          title: unreadable ? "The StackOps settings file has a mistake" : "The multiplexers could not be read",
          body: unreadable ? "The choices made here are kept in that file, and it does not pass its check. Put it right and this page reads again." : readFailure(error, "the multiplexers").body,
          detail: unreadable ? error.message : readFailure(error, "the multiplexers").detail,
          retry: refresh,
          actions: unreadable ? editButton(activity, SETTINGS, { label: "Edit the settings file", small: true }) : restartOffer(),
        })
      ) : (
        <>
          <div className="mux-defaults" ref={defaults}>
            {overview
              ? ROLE_IDS.map(role => {
                  const chosen = overview[role];
                  const item = overview.multiplexers.find(candidate => candidate.name === chosen.name)!;
                  return <DefaultTile key={role} role={role} chosen={chosen} item={item} platform={platform} onKeep={pick} saving={saving} offer={!shown.includes(item)} />;
                })
              : skeleton(2, "card")}
          </div>
          <section className="block">
            {sectionHead(
              "On this machine",
              overview && installed.length > 0 && (
                <span className="count">{usableNow === installed.length ? `${usableNow} ready to use` : `${usableNow} of ${installed.length} ready to use`}</span>
              ),
              <span className="spacer" />,
              overview && installed.length > 0 && control(absent, "the multiplexers that are"),
            )}
            {overview &&
              !installed.length &&
              notice({
                glyph: "layers",
                title: "No multiplexer is installed",
                body: "Nothing on this machine can hold a session yet. Install one of these and it can be picked here.",
                action: install,
              })}
            <div className="mux-grid" ref={grid} style={{ "--cols": perRow(shown.length) } as CSSProperties}>
              {overview
                ? [...shown]
                    .sort((a, b) => rank(a) - rank(b))
                    .map(item => (
                      <MultiplexerCard
                        key={item.name}
                        item={item}
                        capabilities={overview.capabilities}
                        holds={ROLE_IDS.filter(role => overview[role].name === item.name)}
                        marked={marked}
                        platform={platform}
                        onPick={pick}
                        saving={saving}
                        info={running[item.name]}
                      />
                    ))
                : skeleton(3, "card")}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
