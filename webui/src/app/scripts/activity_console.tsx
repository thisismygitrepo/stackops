import { createRef, memo, useEffect, useRef, useState } from "react";
import type { RunSummary } from "../../api/contracts";
import { api } from "../../scripts/state";
import type { Activity } from "./activity";
import { editorOf } from "./activity_editor";
import { openConsole } from "./console_session";

type Session = NonNullable<Awaited<ReturnType<typeof openConsole>>>;

export function createTask(summary: RunSummary, title: string, emoji: string, quiet: boolean) {
  const { promise, resolve } = Promise.withResolvers<RunSummary>();
  if (summary.exit_code !== null) resolve(summary);
  return {
    id: summary.id,
    summary,
    title,
    emoji,
    quiet,
    done: promise,
    settle: resolve,
    editor: editorOf(summary),
    closing: null as Promise<boolean> | null,
    pane: createRef<HTMLDivElement>(),
    linked: summary.exit_code === null,
    session: null as Session | null,
    get terminal() {
      return this.session?.terminal ?? null;
    },
    get sendKeys() {
      return this.session?.sendKeys ?? null;
    },
  };
}

export type ActivityTask = ReturnType<typeof createTask>;

export function fit(task: ActivityTask): boolean {
  const addon = task.session?.fit;
  if (!addon || task.pane.current?.hidden || (task.pane.current?.parentElement?.clientHeight ?? 0) < 40 || !addon.proposeDimensions()) return false;
  addon.fit();
  return true;
}

type ConsoleProps = {
  activity: Activity;
  task: ActivityTask;
  running: boolean;
  active: boolean;
  focus: number;
};

export const TaskConsole = memo(function TaskConsole({ activity, task, running, active, focus }: ConsoleProps) {
  const focusWanted = useRef(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (running || active) return;
    // Workflows read final output after the terminal flushes. Later visits can replay the run from the server.
    const release = window.setTimeout(() => {
      task.linked = false;
      activity.publish();
    }, 30_000);
    return () => window.clearTimeout(release);
  }, [active, running, activity, task]);

  useEffect(() => {
    let mounted = true;
    let drops = 0;
    let timer: number | undefined;

    function disconnect(): void {
      task.session?.socket.close();
      task.terminal?.dispose();
      task.session = null;
    }

    function reconnect() {
      if (!mounted) return;
      if (document.hidden) document.addEventListener("visibilitychange", reconnect, { once: true });
      else void connect();
    }

    function dropped(): void {
      if (!mounted) return;
      disconnect();
      if (task.editor) activity.publish();
      if (task.summary.exit_code !== null) {
        setProblem("This task's output is no longer kept: only the most recent finished tasks are. Reload the page to see what is.");
      } else if (++drops <= 5) {
        timer = window.setTimeout(reconnect, 2000 * drops);
      } else {
        void reconcile();
      }
    }

    async function reconcile() {
      const result = await api.runs().catch(() => null);
      if (!mounted) return;
      const actual = result?.runs.find(run => run.id === task.id);
      if (actual && actual.exit_code !== null) {
        activity.finish(task, actual);
        void connect();
      } else if (result && !actual) {
        activity.finish(task, { ...task.summary, exit_code: -1, finished_at: Date.now() / 1000 });
        setProblem("This task is no longer on the server.");
      } else {
        setProblem("The live connection was lost. Reconnecting…");
        timer = window.setTimeout(reconnect, 30_000);
      }
    }

    async function connect(): Promise<void> {
      if (!mounted || !task.pane.current) return;
      setProblem("");
      const session = await openConsole({
        pane: task.pane.current,
        runId: task.id,
        fitNow: () => fit(task),
        onAdminAsk: () => {
          if (mounted) void activity.adminAsks.look(task);
        },
        onSummary: (summary: RunSummary) => {
          if (mounted) activity.finish(task, summary);
        },
        onDrop: dropped,
      }).catch(() => {
        if (mounted) setProblem("The terminal could not be loaded. Check the connection and try again.");
        return undefined;
      });
      if (session === undefined) return;
      if (!session) {
        if (mounted && task.summary.exit_code === null) dropped();
        return;
      }
      if (!mounted) {
        session.socket.close();
        session.terminal.dispose();
        return;
      }
      task.session = session;
      session.socket.addEventListener(
        "message",
        () => {
          drops = 0;
        },
        { once: true },
      );
      if (task.editor) activity.publish();
      if (focusWanted.current && fit(task)) session.terminal.focus();
      focusWanted.current = false;
    }

    void connect();
    return () => {
      mounted = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", reconnect);
      activity.adminAsks.forget(task);
      disconnect();
    };
  }, [activity, task]);

  useEffect(() => {
    if (!focus || !task.pane.current) return;
    const frame = requestAnimationFrame(() => {
      if (fit(task)) task.terminal?.focus();
      else focusWanted.current = !task.terminal;
    });
    let resize: number | undefined;
    const observer = new ResizeObserver(() => {
      window.clearTimeout(resize);
      resize = window.setTimeout(() => fit(task), 120);
    });
    observer.observe(task.pane.current);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.clearTimeout(resize);
      task.terminal?.blur();
      focusWanted.current = false;
    };
  }, [focus, task]);

  return (
    <>
      <div className={active ? "console active" : "console"} hidden={!active} ref={task.pane} />
      {active && problem && <p className="console active console-error">{problem}</p>}
    </>
  );
});
