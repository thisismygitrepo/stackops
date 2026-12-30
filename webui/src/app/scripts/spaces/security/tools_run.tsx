import { Children, useLayoutEffect, useState, useRef, type CSSProperties, type ReactNode } from "react";
import { useVisibleInterval } from "../../hooks";
import { formatDuration, icon, toast } from "../../../../scripts/dom";
import { api } from "../../../../scripts/state";
import { consoleText } from "../../console_session";
import type { Activity } from "../../activity";
import { button } from "../../widgets";

// Starts a command as a task that stays out of the Activity panel while a sheet watches it. None of these commands asks anything, so the run
// is told not to. `ended` resolves when it is over, with whether it worked and everything it printed. `show` brings the task into the panel.
export async function startWatched(
  activity: Activity,
  { title, emoji, arguments: runArguments }: { title: string; emoji: string; arguments: string[] },
) {
  const task = await activity.start({ title, emoji, arguments: runArguments, interactive: false, reveal: false });
  const text = () => consoleText(task.terminal);
  const ended = task.done.then(summary => {
    return { ok: summary.exit_code === 0, stopped: Boolean(summary.stopped), text: text() };
  });
  return {
    id: task.id,
    startedAt: task.summary.started_at,
    ended,
    text,
    stop: () => api.stopRun(task.id).catch(error => toast(error.message)),
    show: () => activity.reveal(task.id),
  };
}

export type Run = Awaited<ReturnType<typeof startWatched>>;
export type End = Awaited<Run["ended"]>;
export function useWatched(activity: Activity) {
  const alive = useRef(false);
  const current = useRef<Run>(null);
  const [running, setRunning] = useState<Run>();
  const [busy, setBusy] = useState(false);
  const stopping = useRef(false);
  useLayoutEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      current.current?.show();
    };
  }, []);
  async function start(options: Parameters<typeof startWatched>[1]) {
    stopping.current = false;
    setBusy(true);
    try {
      const run = await startWatched(activity, options);
      current.current = run;
      if (stopping.current) void run.stop();
      if (alive.current) setRunning(run);
      else run.show();
      return { ...(await run.ended), show: run.show, startedAt: run.startedAt };
    } finally {
      current.current = null;
      setBusy(false);
      setRunning(undefined);
    }
  }
  function stop() {
    stopping.current = true;
    void current.current?.stop();
  }
  return { start, stop, running, busy, isOpen: () => alive.current };
}

export function RunHolder({ children }: { children: ReactNode }) {
  const holder = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    holder.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);
  return (
    <div ref={holder} className="sec-tool-holder">
      {children}
    </div>
  );
}

export function RunCard({
  title,
  onStop,
  onShow,
  note,
  share,
}: {
  title: string;
  onStop(): void;
  onShow(): void;
  note: string;
  share?: number | null;
}) {
  const [started] = useState(Date.now);
  const [elapsed, setElapsed] = useState(0);
  useVisibleInterval(() => setElapsed((Date.now() - started) / 1000), 1000);
  const meter = share != null && (
    <span className="sec-run-meter">
      <i style={{ "--share": share } as CSSProperties} />
    </span>
  );
  return (
    <div className="sec-run" role="status">
      <i className="ring" />
      <div className="sec-run-text">
        <strong>{title}</strong>
        <span className="sec-run-note">{note}</span>
        {meter}
      </div>
      <span className="sec-run-clock num">{formatDuration(elapsed)}</span>
      <div className="sec-run-actions">
        {button({
          label: "Show the console",
          glyph: "terminal",
          small: true,
          tone: "ghost",
          title: "Closes this and opens the task in the Activity panel",
          onclick: onShow,
        })}
        {button({ label: "Stop", glyph: "stop", small: true, onclick: onStop })}
      </div>
    </div>
  );
}

// How a run ended, as a card: a mark in a tone, a title, a sentence, then whatever the view adds (a link, a path, a list) and its buttons.
export function outcomeCard({
  tone,
  title,
  body,
  extra,
  actions = [],
}: {
  tone: string;
  title: string;
  body?: string;
  extra?: React.ReactNode | React.ReactNode[];
  actions?: React.ReactNode[];
}) {
  return (
    <div className={`sec-outcome ${tone}`} role="status">
      <span className="sec-outcome-mark">{icon(tone === "good" ? "check" : "alert", 20)}</span>
      <div className="sec-outcome-text">
        <h3>{title}</h3>
        {body && <p>{body}</p>}
        {Children.toArray(extra)}
      </div>
      {actions.filter(Boolean).length > 0 && <div className="sec-outcome-actions">{Children.toArray(actions)}</div>}
    </div>
  );
}
