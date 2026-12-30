import { useEffect, useMemo, useReducer, useRef } from "react";
import type { RunSummary } from "../../api/contracts";
import { Icon, formatDuration, tildify, toast } from "../../scripts/dom";
import { api, state } from "../../scripts/state";
import type { Activity } from "./activity";
import type { ActivityTask } from "./activity_console";
import { closeEditor } from "./activity_editor";
import { CONFIRMED_RUNS } from "./catalog";
import { consoleText } from "./console_session";
import { burst } from "./motion";
import { outputActions } from "./widgets";

const MARK_GLYPHS = { done: "check", stopped: "stop", failed: "alert" } as const;

export function statusOf(summary: RunSummary): "running" | "done" | "stopped" | "failed" {
  if (summary.exit_code === null) return "running";
  if (summary.exit_code === 0) return "done";
  return summary.stopped ? "stopped" : "failed";
}

export function isOneOf(entries: readonly string[], args: readonly string[]): boolean {
  return entries.some(entry => entry.split(" ").every((word, index) => (word.startsWith("--") ? args.includes(word) : args[index] === word)));
}

function TaskDuration({ summary, visible }: { summary: RunSummary; visible: boolean }) {
  const status = statusOf(summary);
  const [, tick] = useReducer((value: number) => value + 1, 0);
  useEffect(() => {
    if (!visible || status !== "running") return;
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [visible, status]);

  const elapsed = formatDuration((summary.finished_at ?? Date.now() / 1000) - summary.started_at);
  if (status === "running")
    return (
      <p>
        Running for {elapsed} in {tildify(summary.working_directory, state.boot.home)}
      </p>
    );
  if (status === "done") return <p>Finished in {elapsed}</p>;
  return (
    <p>
      Stopped after {elapsed}
      {status === "failed" && ` with a problem (code ${summary.exit_code})`}
    </p>
  );
}

type HeroProps = { task: ActivityTask; visible: boolean; start: Activity["start"] };

export function ActivityHero({ task, visible, start }: HeroProps) {
  const { title, summary, editor } = task;
  const status = statusOf(summary);
  const mark = useRef<HTMLSpanElement>(null);
  const previous = useRef(status);
  useEffect(() => {
    if (previous.current === "running" && status === "done" && visible && mark.current) burst(mark.current);
    previous.current = status;
  }, [visible, status]);
  const [copy, save] = useMemo(() => outputActions(() => consoleText(task.terminal), task.title), [task]);

  function runAgain() {
    start({
      title,
      emoji: task.emoji,
      arguments: summary.arguments,
      interactive: summary.interactive,
      reveal: true,
      workingDirectory: summary.working_directory,
    }).catch((error: Error) => toast(error.message));
  }

  return (
    <div className="task-hero">
      <span ref={mark} className={`task-mark ${status}`}>
        {status === "running" ? <i className="ring" /> : <Icon name={MARK_GLYPHS[status]} size={22} />}
      </span>
      <div className="task-text">
        <h3>{title}</h3>
        <TaskDuration summary={summary} visible={visible} />
      </div>
      <div className="task-actions">
        {copy}
        {save}
        {status === "running" && !editor && (
          <button type="button" className="btn danger small" onClick={() => api.stopRun(task.id).catch((error: Error) => toast(error.message))}>
            <Icon name="stop" size={14} />
            <span>Stop</span>
          </button>
        )}
        {status === "running" && editor && (
          <button
            type="button"
            className="btn plain small"
            onClick={() => closeEditor(task)}
            title="Closes the editor. If something is not saved, you are asked what to do with it."
          >
            <Icon name="close" size={14} />
            <span>Close editor</span>
          </button>
        )}
        {status !== "running" && !isOneOf(CONFIRMED_RUNS, summary.arguments) && (
          <button type="button" className="btn plain small" onClick={runAgain}>
            <Icon name="refresh" size={14} />
            <span>{editor ? "Open again" : "Run again"}</span>
          </button>
        )}
      </div>
    </div>
  );
}
