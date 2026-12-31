import { createRef, useEffect, useRef, useSyncExternalStore } from "react";
import { FINISHED_RUNS_KEPT, type RunRequest, type RunSummary } from "../../api/contracts";
import { Icon, toast } from "../../scripts/dom";
import { api, emit, state } from "../../scripts/state";
import { createTask, fit, TaskConsole, type ActivityTask } from "./activity_console";
import { closeEditor, EditorBar } from "./activity_editor";
import { ActivityHero, isOneOf, statusOf } from "./activity_hero";
import { createAdminAsks } from "./activity_password";
import { CHAT_RUNS } from "./catalog";
import { markStale } from "./data";
import { replay } from "./motion";
import { confirmAction } from "./overlays";
import { emojiTile } from "./widgets";
import { fullTitleOf } from "./words";

type Mode = "open" | "closed" | "max";
type StartOptions = Pick<RunRequest, "arguments" | "interactive"> & {
  title?: string;
  emoji?: string;
  reveal: boolean;
  wide?: boolean;
  workingDirectory?: string;
};

function describe(args: string[]) {
  for (let length = args.length; length > 0; length -= 1) {
    const node = state.nodes.get(args.slice(0, length).join(" "));
    if (node) return { title: fullTitleOf(node), emoji: node.icon };
  }
  return { title: "Task", emoji: "" };
}

export function createActivity() {
  const tasks = new Map<string, ActivityTask>();
  const listeners = new Set<() => void>();
  const panel = createRef<HTMLElement>();
  const adminAsks = createAdminAsks(reveal);
  let active: ActivityTask | undefined;
  let mode: Mode = "closed";
  let closing: number | undefined;
  let focus = 0;
  let completed = 0;
  // Starts the server has not answered yet, by what they start: a second press on the same button gets the first press's task.
  const starting = new Map<string, Promise<ActivityTask>>();
  // What each task was started as: the folder as it was asked for (the server writes it out in full) and the command's words.
  const startedAs = new Map<string, string>();
  const keyOf = ({ id, summary }: ActivityTask) => startedAs.get(id) ?? `${summary.working_directory}\n${JSON.stringify(summary.arguments)}`;

  function snapshot() {
    const all = [...tasks.values()];
    const visible = all.filter(task => !task.quiet);
    const running = visible.filter(task => task.summary.exit_code === null).length;
    return { active, all, visible, running, mode, focus, completed };
  }
  let current = snapshot();
  function publish() {
    current = snapshot();
    for (const notify of listeners) notify();
  }

  function setMode(next: Mode) {
    window.clearTimeout(closing);
    if (
      next === "closed" &&
      mode !== "closed" &&
      current.all.some(({ summary }) => summary.exit_code === null && isOneOf(CHAT_RUNS, summary.arguments))
    )
      markStale();
    mode = next;
    if (mode !== "closed" && active) {
      active.linked = true;
      focus += 1;
    }
    publish();
  }

  function reveal(id: string) {
    const task = tasks.get(id);
    if (!task) return;
    const wasQuiet = task.quiet;
    task.quiet = false;
    active = task;
    setMode(mode === "closed" ? "open" : mode);
    if (wasQuiet) emit("runs");
  }

  function finish(task: ActivityTask, summary: RunSummary) {
    if (!tasks.has(task.id)) return;
    const notify = task.summary.exit_code === null && !task.quiet;
    task.summary = summary;
    adminAsks.forget(task);
    task.settle(summary);
    if (notify) {
      completed += 1;
      markStale();
      const status = statusOf(summary);
      if (mode === "closed" && status !== "running") {
        const message = { done: "finished", stopped: "stopped", failed: "stopped with a problem" }[status];
        toast(`${task.title} ${message}.`, status === "failed" ? "error" : "info");
      }
    }
    publish();
    emit("runs");
  }

  async function remove(...ids: string[]) {
    const gone = ids.map(id => tasks.get(id)).filter(task => task !== undefined);
    if (!gone.length) return;
    await Promise.all(gone.map(task => api.deleteRun(task.id).catch((error: Error) => toast(error.message))));
    for (const task of gone) {
      if (task.summary.exit_code === null) task.settle({ ...task.summary, exit_code: -1, stopped: true, finished_at: Date.now() / 1000 });
      adminAsks.forget(task);
      tasks.delete(task.id);
      startedAs.delete(task.id);
    }
    if (active && !tasks.has(active.id)) {
      active = [...tasks.values()].findLast(task => !task.quiet);
      setMode(mode);
    } else publish();
    emit("runs");
  }

  // The task still running that these words start, if there is one. A page asks this to show a button as busy and keep it from being pressed
  // again (`useRunning` in hooks.ts keeps the answer up to date).
  function running(words: readonly string[]) {
    return current.all.find(({ summary }) => summary.exit_code === null && words.every((word, index) => summary.arguments[index] === word));
  }

  // One command is one task while it runs. Pressing its button again, before the server has answered or while the task is still going,
  // shows that task and does not start a second one beside it. A chat is the exception: two of them side by side is what was asked for.
  function start(options: StartOptions) {
    const folder = options.workingDirectory ?? state.settings.workingDirectory;
    const words = JSON.stringify(options.arguments);
    const key = `${folder}\n${words}`;
    const pending = starting.get(key);
    if (pending) return pending;
    const going = !isOneOf(CHAT_RUNS, options.arguments) && current.all.find(task => task.summary.exit_code === null && keyOf(task) === key);
    if (going) {
      if (options.reveal) reveal(going.id);
      toast(`${going.title} is already running.`, "info");
      return Promise.resolve(going);
    }
    const started = launch(options)
      .then(task => {
        startedAs.set(task.id, key);
        return task;
      })
      .finally(() => starting.delete(key));
    starting.set(key, started);
    return started;
  }

  async function launch({ arguments: args, interactive, reveal: show, wide, title, emoji, workingDirectory }: StartOptions) {
    if (show) window.clearTimeout(closing);
    const width = Math.min(panel.current?.offsetWidth || 760, window.innerWidth);
    const size =
      active?.terminal && fit(active)
        ? { rows: active.terminal.rows, columns: active.terminal.cols }
        : { rows: 28, columns: Math.max(60, Math.floor((width - 64) / 7.85)) };
    const summary = await api.startRun({
      arguments: args,
      working_directory: workingDirectory ?? state.settings.workingDirectory,
      interactive,
      ...size,
    });
    // The server trims finished runs in launch order just before registering a new one.
    if (tasks.size > FINISHED_RUNS_KEPT) {
      const finished = current.all.filter(task => task.summary.exit_code !== null);
      for (const expired of finished.slice(0, -FINISHED_RUNS_KEPT)) {
        if (expired !== active || show || mode === "closed") tasks.delete(expired.id);
      }
      if (active && !tasks.has(active.id)) active = [...tasks.values()].findLast(task => !task.quiet);
    }
    const info = title !== undefined && emoji !== undefined ? { title, emoji } : describe(args);
    const task = createTask(summary, title ?? info.title, emoji ?? info.emoji, !show);
    tasks.set(task.id, task);
    if (show) active = task;
    if (wide) setMode("max");
    else if (show) setMode(mode === "closed" ? "open" : mode);
    else publish();
    emit("runs");
    return task;
  }

  async function restore() {
    const { runs } = await api.runs();
    for (const run of runs) {
      if (tasks.has(run.id)) continue;
      const { title, emoji } = describe(run.arguments);
      tasks.set(run.id, createTask(run, title, emoji, false));
    }
    active ??= [...tasks.values()].findLast(task => !task.quiet);
    setMode(mode);
    emit("runs");
  }

  function closeOnPageClick(event: MouseEvent) {
    if (mode === "closed" || !(event.target instanceof Element) || !event.target.closest(".frame")) return;
    window.clearTimeout(closing);
    closing = window.setTimeout(() => setMode("closed"));
  }

  return {
    start,
    running,
    restore,
    reveal,
    remove,
    panel,
    setMode,
    publish,
    finish,
    adminAsks,
    closeOnPageClick,
    getSnapshot: () => current,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    runs: () =>
      current.visible.map(({ summary, title, emoji }) => ({
        ...summary,
        title,
        emoji,
        get tile() {
          return emojiTile(emoji || "✨", title, 34);
        },
      })),
  };
}

export type Activity = ReturnType<typeof createActivity>;

export function ActivityIndicator({ activity }: { activity: Activity }) {
  const { visible, running, mode, completed } = useSyncExternalStore(activity.subscribe, activity.getSnapshot);
  const pill = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (completed && pill.current && !document.hidden) replay(pill.current, "pulse");
  }, [completed]);
  return (
    <button
      ref={pill}
      className={["activity-pill", running && "busy", mode !== "closed" && "open"].filter(Boolean).join(" ")}
      type="button"
      title={mode === "closed" ? "Show what is running" : "Hide activity"}
      aria-expanded={mode !== "closed"}
      // While something runs the words carry the number. The badge is for what is kept in the panel once nothing does.
      data-count={running ? "" : visible.length || ""}
      onClick={() => activity.setMode(mode === "closed" ? "open" : "closed")}
    >
      <span className="activity-glyph">{running ? <i className="ring" /> : <Icon name="bolt" size={15} />}</span>
      <span>{running ? `${running} running` : "Activity"}</span>
    </button>
  );
}

function watchVisibility(update: () => void) {
  document.addEventListener("visibilitychange", update);
  return () => document.removeEventListener("visibilitychange", update);
}

export function ActivityPanel({ activity }: { activity: Activity }) {
  const { active, all, visible, mode, focus } = useSyncExternalStore(activity.subscribe, activity.getSnapshot);
  const pageVisible = useSyncExternalStore(watchVisibility, () => !document.hidden);
  const open = pageVisible && mode !== "closed";
  const finished = visible.filter(task => task.summary.exit_code !== null);
  const sizeLabel = mode === "max" ? "Back to the usual size" : "Fill the window";
  useEffect(() => {
    if (!open) return;
    document.addEventListener("click", activity.closeOnPageClick, true);
    return () => {
      document.removeEventListener("click", activity.closeOnPageClick, true);
      // The panel is put away with the focus inside it, which would leave the keyboard nowhere: it goes back to the panel's button.
      const focused = document.activeElement;
      if (activity.getSnapshot().mode === "closed" && (focused === document.body || activity.panel.current?.contains(focused)))
        document.querySelector<HTMLElement>(".activity-pill")?.focus({ preventScroll: true });
    };
  }, [activity, open]);

  async function removeTask(task: ActivityTask) {
    if (task.summary.exit_code === null && task.editor) {
      if (!(await closeEditor(task))) return;
      await task.done;
    } else if (
      task.summary.exit_code === null &&
      !(await confirmAction({
        title: `Stop “${task.title}”?`,
        body: "It is still running. Removing it stops it.",
        confirm: "Stop and remove",
        tone: "danger",
      }))
    )
      return;
    await activity.remove(task.id);
  }

  return (
    <aside className="activity" ref={activity.panel} data-mode={mode} aria-label="Activity" inert={mode === "closed"}>
      <header className="activity-head">
        <h2>Activity</h2>
        <span className="spacer" />
        <button
          type="button"
          className="icon-btn"
          title="Clear finished tasks"
          aria-label="Clear finished tasks"
          hidden={!finished.length}
          onClick={() => activity.remove(...finished.map(task => task.id))}
        >
          <Icon name="trash" size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title={sizeLabel}
          aria-label={sizeLabel}
          onClick={() => activity.setMode(mode === "max" ? "open" : "max")}
        >
          <Icon name={mode === "max" ? "shrink" : "expand"} size={16} />
        </button>
        <button type="button" className="icon-btn" title="Hide activity" aria-label="Hide activity" onClick={() => activity.setMode("closed")}>
          <Icon name="close" size={16} />
        </button>
      </header>
      <div className="task-chips" role="tablist">
        {visible.map(task => (
          <div className="task-chip" role="presentation" key={task.id} data-status={statusOf(task.summary)}>
            <button type="button" className="chip-tab" role="tab" aria-selected={task === active} onClick={() => activity.reveal(task.id)}>
              <i className="dot" />
              <span>{task.title}</span>
            </button>
            <button type="button" className="chip-close" title="Remove" aria-label={`Remove ${task.title}`} onClick={() => removeTask(task)}>
              <Icon name="close" size={11} />
            </button>
          </div>
        ))}
      </div>
      {active ? (
        <ActivityHero key={active.id} task={active} visible={open} start={activity.start} />
      ) : (
        <div className="task-hero">
          <div className="notice">
            <span className="notice-glyph">
              <Icon name="bolt" size={22} />
            </span>
            <h3>Nothing running</h3>
            <p>Whatever you start shows up here, live.</p>
          </div>
        </div>
      )}
      {open && active?.editor === "hx" && active.summary.exit_code === null && <EditorBar task={active} />}
      <div className="task-consoles">
        {all
          .filter(task => task.linked || (task === active && open))
          .map(task => (
            <TaskConsole
              key={task.id}
              activity={activity}
              task={task}
              active={task === active && open}
              running={task.summary.exit_code === null}
              focus={task === active && open ? focus : 0}
            />
          ))}
      </div>
    </aside>
  );
}
