import { asError } from "../../../../../scripts/state";
import { formatClock, icon, toast } from "../../../../../scripts/dom";
import { Children, useRef, useState, useLayoutEffect, type ReactNode } from "react";
import type { Activity } from "../../../activity";
import { button, iconButton } from "../../../widgets";

export type Runner = ReturnType<typeof useRunner>;
export type RunResult = { exitCode: number | null; publishedAs?: string };
type Job = { key: string; title: string; running: string; publishedAs?: string };
type Running = Job & { phase: "starting" | "running"; id?: string };
type Finished = Job & RunResult & { phase: "done"; id: string; stopped: boolean; finishedAt: number; note: string; changed: boolean };
type RunOptions<S> = Job & {
  emoji: string;
  arguments: string[];
  interactive: boolean;
  before: S;
  after(): Promise<S | null>;
  tell(before: S, after: S, result: RunResult): string;
  changed?(before: S, after: S): boolean;
};

// The view's tasks, one at a time: every tool here writes into the same source folder, and a release wants that folder left alone.
// A task is known by `key`, the part of the view that started it, which shows what it is doing and what it did (`runStrip`).
// `before` is read when the task starts; once it has ended `after` reads the same again and `tell` turns the two into a sentence.
export function useRunner(activity: Activity) {
  const [current, setCurrent] = useState<Running | Finished | null>(null);
  const locked = useRef(false);
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  // Anything else given is kept with the task, for `tell` to read.
  async function start<S>({
    key,
    title,
    emoji,
    arguments: taskArguments,
    interactive,
    running,
    before,
    after,
    tell,
    changed,
    ...extra
  }: RunOptions<S>) {
    if (!active.current || locked.current) return;
    locked.current = true;
    const starting: Running = { ...extra, key, title, running, phase: "starting" };
    setCurrent(starting);
    let task;
    try {
      task = await activity.start({ title, emoji, arguments: taskArguments, interactive, reveal: true });
    } catch (cause) {
      const error = asError(cause);
      locked.current = false;
      setCurrent(null);
      toast(error.message);
      return;
    }
    setCurrent({ ...starting, phase: "running", id: task.id });
    const outcome = await task.done;
    if (!active.current) return;
    const finished: Finished = {
      ...starting,
      id: task.id,
      phase: "done",
      exitCode: outcome.exit_code,
      stopped: Boolean(outcome.stopped),
      finishedAt: outcome.finished_at ?? Date.now() / 1000,
      note: "",
      changed: false,
    };
    // A reading that fails afterwards leaves the comparison out; how the task went is still said.
    const now = await after().catch(() => null);
    if (now !== null) {
      finished.note = tell(before, now, finished);
      finished.changed = changed?.(before, now) ?? false;
    }
    locked.current = false;
    setCurrent(finished);
  }

  return {
    start,
    current,
    busy: current !== null && current.phase !== "done",
    reveal: () => current?.id && activity.reveal(current.id),
    dismiss: () => setCurrent(null),
  };
}

// What the view's task is doing, or how it went and what it changed. It stands over whichever job is on show, since a task holds the
// buttons of all three back.
export function runStrip(runner: Runner) {
  const run = runner.current;
  if (!run) return null;
  const strip = (tone: string, mark: ReactNode, title: string, body: string, ...tail: ReactNode[]) => (
    <div className={`stackops-maintain-strip ${tone}`}>
      {mark}
      <div className="stackops-maintain-strip-text">
        <strong>{title}</strong>
        {body && <p>{body}</p>}
      </div>
      {Children.toArray(tail)}
    </div>
  );
  const look = (label: string) => button({ label, glyph: "terminal", small: true, onclick: runner.reveal });
  if (run.phase !== "done")
    return strip(
      "working",
      <i className="ring" />,
      run.running,
      "It runs in the Activity panel, where you can watch it.",
      run.id && look("Show progress"),
    );
  const at = `Finished at ${formatClock(run.finishedAt)}.`;
  const dismiss = iconButton("close", "Dismiss", runner.dismiss);
  const said = (lead: string) => `${lead} ${run.note} ${at}`.replace(/\s+/g, " ");
  if (run.exitCode === 0) return strip("good", icon("check", 18), run.title, said("Done."), look("Show what happened"), dismiss);
  if (run.stopped)
    return strip(
      "",
      icon("stop", 18),
      run.title,
      said("It was stopped. Whatever it had finished by then stays done."),
      look("Show what happened"),
      dismiss,
    );
  return strip(
    "bad",
    icon("alert", 18),
    run.title,
    said("It stopped with a problem. Show what happened to read what it said."),
    look("Show what happened"),
    dismiss,
  );
}
