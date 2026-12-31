import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MultiplexerOverview, RunningView, SessionMultiplexer } from "../../../api/contracts";
import { icon, toast } from "../../../scripts/dom";
import { request } from "../../../scripts/state";
import type { Activity } from "../activity";
import { Segments } from "../controls";
import { markStale, query } from "../data";
import { useStale } from "../hooks";
import { usePanel } from "../live_panel";
import { rise } from "../motion";
import { confirmAction } from "../overlays";
import { button, notice } from "../widgets";
import { plural } from "../words";
import { failure } from "./sessions/failure";
import { wordsOf } from "./sessions/multiplexer/words";
import { Row, type Command, type Summary } from "./sessions/running_row";
import { askToSave, canSave } from "./sessions/save_layout";

const API = "/api/terminal/multiplexer";
const MISSING_PROGRAM = /\[Errno 2\] No such file or directory: '([^'/\\]+)'/;
type Elsewhere = { name: SessionMultiplexer; count: number };

// The multiplexers that hold something right now besides the one sessions start in, so the page can offer a look at them. Read once on
// arrival and again whenever something was changed through the app. One that cannot be read is left out: the Multiplexer page says why.
function useElsewhere() {
  const [found, setFound] = useState<{ home: SessionMultiplexer; others: Elsewhere[] }>();
  const [round, setRound] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      const overview = await request<MultiplexerOverview>("GET", API, undefined, signal);
      const home = overview.session.name as SessionMultiplexer;
      const ready = overview.multiplexers.filter(item => item.supported && item.installed && !item.problem && item.name !== home);
      const views = await Promise.all(
        ready.map(item => request<RunningView>("GET", `${API}/sessions?name=${encodeURIComponent(item.name)}`, undefined, signal).catch(() => null)),
      );
      const others = views.flatMap(view => (view?.count ? [{ name: view.name as SessionMultiplexer, count: view.count }] : []));
      if (!signal.aborted) setFound({ home, others });
    })().catch(() => undefined);
    return () => controller.abort();
  }, [round]);
  const again = () => setRound(value => value + 1);
  useStale(again);
  return { found, again };
}

function SessionList({ summary, activity, quietly, save }: { summary: Summary; activity: Activity; quietly: (command: Command) => Promise<void>; save: (names: string[]) => void }) {
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    if (list.current) rise(list.current);
  }, []);
  const { backend, sessions } = summary;
  if (!sessions.length)
    return (
      <p className="sessions-quiet">
        {icon("layers", 16)}
        <span>Nothing is running in {wordsOf(backend).title}. Launch a layout below to start a session.</span>
      </p>
    );
  return (
    <ul className="session-list sessions-running" ref={list}>
      {sessions.map(session => (
        <Row key={`${backend}:${session.id}`} session={session} backend={backend} activity={activity} quietly={quietly} save={save} />
      ))}
    </ul>
  );
}

// `onRunning` hears the names of the sessions in the multiplexer layouts start in, and nothing while another one is being looked at.
export function RunningSessions({ activity, onRunning }: { activity: Activity; onRunning: (running?: { backend: SessionMultiplexer; names: string[] }) => void }) {
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<SessionMultiplexer>();
  const [summary, setSummary] = useState<Summary>();
  const [seen, setSeen] = useState<Partial<Record<SessionMultiplexer, number>>>({});
  const pending = useRef(false);
  const { found, again } = useElsewhere();
  const quietly = async ({ ask, title, emoji, arguments: args, done }: Command) => {
    if (pending.current) return;
    pending.current = true;
    try {
      if (ask && !(await confirmAction(ask))) return;
      setBusy(true);
      const run = await activity.start({ title, emoji, arguments: args, interactive: false, reveal: false });
      const outcome = await run.done;
      if (outcome.exit_code !== 0) return activity.reveal(run.id);
      void activity.remove(run.id);
      toast(done, "info");
      markStale();
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const save = async (names: string[]) => {
    if (!summary || pending.current) return;
    try {
      const command = await askToSave(names, summary.backend);
      if (!command) return;
      await quietly({
        title: names.length === 1 ? `Save ${names[0]} as a layout` : `Save ${names.length} sessions as layouts`,
        emoji: "💾",
        arguments: command,
        done: names.length === 1 ? `Saved “${names[0]}” to your layouts.` : `Saved ${names.length} sessions to your layouts.`,
      });
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    }
  };
  const choices = found ? [found.home, ...found.others.map(item => item.name)] : [];
  const chosen = picked && choices.includes(picked) ? picked : found?.home;
  const label = (name: SessionMultiplexer) => {
    const count = seen[name] ?? found?.others.find(item => item.name === name)?.count;
    return count ? `${wordsOf(name).title} ${count}` : wordsOf(name).title;
  };
  const elsewhere = !!picked && picked !== found?.home;
  const many = summary && summary.sessions.length > 1 && canSave(summary.backend);
  const panel = usePanel<Summary>({
    title: "Running now",
    busy,
    count: summary?.sessions.length && choices.length < 2 ? `${plural(summary.sessions.length, "session")} in ${wordsOf(summary.backend).title}` : "",
    actions: (
      <>
        {choices.length > 1 && chosen && (
          <div className="panel-quick">
            <Segments options={choices.map(name => [name, label(name)] as const)} chosen={chosen} onPick={setPicked} />
          </div>
        )}
        {many && button({ label: "Save all as layouts", glyph: "layers", small: true, tone: "ghost", onclick: () => save(summary.sessions.map(session => session.name)) })}
      </>
    ),
    load: async fresh => {
      if (fresh) again();
      const result = await query<Summary>(["terminal", "summary", "--json", ...(picked ? ["--backend", picked] : [])], fresh);
      if (result.json === undefined) throw new Error(result.text || "The sessions could not be read.");
      return result.json;
    },
    render(data) {
      setSummary(data);
      setSeen(previous => ({ ...previous, [data.backend]: data.sessions.length }));
      if (!elsewhere) onRunning({ backend: data.backend, names: data.sessions.map(session => session.name) });
      return null;
    },
    children: data => <SessionList summary={data} activity={activity} quietly={quietly} save={save} />,
    explain(error, { reload }) {
      setSummary(undefined);
      if (!elsewhere) onRunning(undefined);
      const choose = (
        <a className="btn small" href="#/sessions/multiplexer">
          {icon("sliders", 14)}
          <span>Choose another</span>
        </a>
      );
      const name = MISSING_PROGRAM.exec(error.message)?.[1];
      if (!name)
        return failure({
          title: "The running sessions could not be read",
          body: "The program that keeps the sessions did not give a list of them.",
          detail: error.message.replace(/^error:\s*/i, ""),
          retry: reload,
          actions: choose,
        });
      return notice({
        glyph: "download",
        title: `${wordsOf(name).title} is not installed`,
        body: `Sessions are kept by a program for the terminal, and ${wordsOf(name).title} is the one this machine is set to use. Install it, or choose another.`,
        action: (
          <div className="dialog-actions">
            {choose}
            <a className="btn small primary" href={`#/apps/${encodeURIComponent(name)}`}>
              {icon("download", 14)}
              <span>{`Install ${wordsOf(name).title}`}</span>
            </a>
          </div>
        ),
      });
    },
  });
  const { refresh } = panel;
  useEffect(() => {
    if (picked) refresh();
  }, [picked, refresh]);
  return panel.view;
}
