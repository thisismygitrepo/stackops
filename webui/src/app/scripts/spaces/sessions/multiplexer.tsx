import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type * as W from "../../../../api/contracts";
import { asError, HttpError, request, state } from "../../../../scripts/state";
import "../../../styles/terminal_multiplexer.css";
import { icon, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import { markStale } from "../../data";
import { replay, rise } from "../../motion";
import type { PageProps } from "../../Panel";
import { backLink, editButton } from "../../space_kit";
import { button, notice, sectionHead, skeleton } from "../../widgets";
import { plural, titleOf } from "../../words";
import { MultiplexerCard } from "./multiplexer/card";
import { DefaultTile } from "./multiplexer/defaults";
import { ADDRESS, API, LEDE, PATH, ROLES, ROLE_IDS, isReady, standingOf, wordsOf } from "./multiplexer/words";
import { restartOffer } from "../../server_restart";
import { toolArrival } from "../arrival";
import { usePageRead } from "../read";

const RANKS: Record<string, number> = { ready: 0, problem: 1, missing: 2, unsupported: 3 };
const SETTINGS = { title: "the StackOps settings", kind: "config" };
const { open, useArrival } = toolArrival(ADDRESS);
export { open };
const read = (signal: AbortSignal) => request<W.MultiplexerOverview>("GET", API, undefined, signal);

export function Page({ context: { activity, tools }, rest }: PageProps) {
  const { platform } = state.boot;
  const arrival = useArrival();
  const [dismissed, setDismissed] = useState<typeof arrival>();
  const marked = arrival !== dismissed && arrival ? arrival.preset : {};
  const { data: overview, loading, error, refresh } = usePageRead(read);
  const [running, setRunning] = useState<Record<string, W.RunningView>>({});
  const [saving, setSaving] = useState<string>();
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
  const multiplexers = overview?.multiplexers ?? [];
  const rank = (item: W.MultiplexerView) => RANKS[standingOf(item, platform).id];
  const first =
    multiplexers.find(item => item.name === overview?.session.fallback && item.supported && item.in_catalog) ??
    multiplexers.find(item => item.supported && item.in_catalog);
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
          {agentButton(activity, { commands: [PATH] })}
          {button({
            label: "All options",
            glyph: "sliders",
            title: "The same two choices as a plain form, run as a task you can watch",
            onclick: () => tools.open(PATH, { plain: true }),
          })}
          {button({
            label: "Check again",
            glyph: "refresh",
            title: "Read the settings and what is running once more",
            className: "mux-again",
            onclick: refresh,
          })}
        </div>
      </header>
      {error ? (
        notice({
          glyph: "alert",
          tone: "bad",
          title: unreadable ? "The StackOps settings file cannot be read" : "This didn't load",
          body: error.message,
          action: (
            <div className="dialog-actions">
              {button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh })}
              {unreadable ? (
                <>
                  {agentButton(
                    activity,
                    filePlace(SETTINGS, {
                      notes: [`The web UI could not read this file: ${error.message}`],
                      ideas: ["Fix what is wrong with this file"],
                    }),
                    { small: true },
                  )}
                  {editButton(activity, SETTINGS, { label: "Edit the settings file", small: true })}
                </>
              ) : (
                restartOffer()
              )}
            </div>
          ),
        })
      ) : (
        <>
          <div className="mux-defaults" ref={defaults}>
            {overview
              ? ROLE_IDS.map(role => {
                  const chosen = overview[role];
                  const item = multiplexers.find(candidate => candidate.name === chosen.name)!;
                  return (
                    <DefaultTile
                      key={role}
                      role={role}
                      chosen={chosen}
                      item={item}
                      platform={platform}
                      info={running[chosen.name]}
                      onKeep={pick}
                      saving={saving}
                    />
                  );
                })
              : skeleton(2, "card")}
          </div>
          <section className="block">
            {sectionHead(
              "On this machine",
              overview && (
                <span className="count">
                  {multiplexers.filter(isReady).length} of {multiplexers.length} ready to use
                </span>
              ),
            )}
            {overview &&
              !multiplexers.some(item => item.installed) &&
              notice({
                glyph: "layers",
                title: "No multiplexer is installed",
                body: "Nothing on this machine can hold a session yet. Install one of these and it can be picked here.",
                action: install,
              })}
            <div className="mux-grid" ref={grid}>
              {overview
                ? [...multiplexers]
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
                : skeleton(5, "card")}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
