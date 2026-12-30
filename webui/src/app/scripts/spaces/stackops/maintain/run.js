import { formatClock, h, icon, toast } from "../../../../../scripts/dom";
import { button, iconButton } from "../../../widgets";

// The view's tasks, one at a time: every tool here writes into the same source folder, and a release wants that folder left alone.
// A task is known by `key`, the part of the view that started it, which shows what it is doing and what it did (`runStrip`).
// `before` is read when the task starts; once it has ended `after` reads the same again and `tell` turns the two into a sentence.
export function createRunner({ activity, onChange }) {
  let current = null;

  // Anything else given is kept with the task, for `tell` to read.
  async function start({ key, title, emoji, arguments: taskArguments, interactive, running, before, after, tell, ...extra }) {
    if (current && current.phase !== "done") return;
    current = { ...extra, key, title, running, phase: "starting" };
    onChange();
    let task;
    try {
      task = await activity.start({ title, emoji, arguments: taskArguments, interactive, reveal: true });
    } catch (error) {
      current = null;
      onChange();
      toast(error.message);
      return;
    }
    current = { ...current, phase: "running", id: task.id };
    onChange();
    const outcome = await task.done;
    const finished = { ...current, phase: "done", exitCode: outcome.exit_code, stopped: Boolean(outcome.stopped), finishedAt: outcome.finished_at ?? Date.now() / 1000, note: "", before, now: null };
    // A reading that fails afterwards leaves the comparison out; how the task went is still said.
    finished.now = await after().catch(() => null);
    if (finished.now !== null) finished.note = tell(before, finished.now, finished);
    current = finished;
    onChange();
  }

  return {
    start,
    current: () => current,
    busy: () => current !== null && current.phase !== "done",
    reveal: () => current?.id && activity.reveal(current.id),
    dismiss() {
      current = null;
      onChange();
    },
  };
}

// What the task that `key` started is doing, or how it went and what it changed. Nothing for a part with no task of its own.
export function runStrip(runner, key) {
  const run = runner.current();
  if (!run || run.key !== key) return null;
  const strip = (tone, mark, title, body, ...tail) => h("div", { class: `stackops-maintain-strip ${tone}` }, mark, h("div", { class: "stackops-maintain-strip-text" }, h("strong", { text: title }), body && h("p", { text: body })), ...tail);
  const look = (label) => button({ label, glyph: "terminal", small: true, onclick: runner.reveal });
  if (run.phase !== "done") return strip("working", h("i", { class: "ring" }), run.running, "It runs in the Activity panel, where you can watch it.", run.id && look("Show progress"));
  const at = `Finished at ${formatClock(run.finishedAt)}.`;
  const dismiss = iconButton("close", "Dismiss", runner.dismiss);
  const said = (lead) => `${lead} ${run.note} ${at}`.replace(/\s+/g, " ");
  if (run.exitCode === 0) return strip("good", icon("check", 18), run.title, said("Done."), look("Show what happened"), dismiss);
  if (run.stopped) return strip("", icon("stop", 18), run.title, said("It was stopped. Whatever it had finished by then stays done."), look("Show what happened"), dismiss);
  return strip("bad", icon("alert", 18), run.title, said("It stopped with a problem, and the console shows what it said."), look("Show what happened"), dismiss);
}
