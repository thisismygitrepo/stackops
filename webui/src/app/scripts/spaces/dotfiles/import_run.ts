import { asError } from "../../../../scripts/state";
import type * as W from "../../../../api/contracts";
import type { AppContext } from "../../context";
import type { Activity } from "../../activity";
import { toast } from "../../../../scripts/dom";
import { markStale } from "../../data";
import { button } from "../../widgets";
import { reasonOf, runBanner, typeWhenAsked } from "./kit";
import { APPLY_PRESET, IMPORT_PROMPT, SYNC_PATH, count } from "./words";

export interface ImportRun {
  phase: "working" | "done";
  overSsh: boolean;
  remote: string;
  id: string;
  needsTyping: boolean;
  result: "" | "done" | "stopped" | "failed";
  reason: string;
  files: number;
}

// Runs the import command as a task and reports how it stands through `onPhase`. With `password` it brings in the archive at `source`, typing
// the password into the command's prompt. Without one it copies straight from `remote` over SSH, in sight, because a sign-in may be asked for.
// A task that runs out of sight does not tell the pages to read again when it ends, so that is done here: the whole folder has changed.
export async function runImport({
  activity,
  source,
  password,
  remote,
  read,
  onPhase,
  signal,
}: {
  signal: AbortSignal;
  activity: Activity;
  source: string;
  password: string | null;
  remote: string;
  read: () => Promise<W.ImportState | null>;
  onPhase: (run: ImportRun) => void;
}) {
  const overSsh = password === null;
  let task;
  try {
    task = await activity.start({
      title: overSsh ? `Copy dotfiles from ${remote}` : "Bring in dotfiles",
      emoji: "📥",
      interactive: true,
      reveal: overSsh,
      arguments: ["devops", "config", "dotfiles", "import", ...(overSsh ? ["--ssh", "--remote", remote] : ["--url", source])],
    });
  } catch (cause) {
    const error = asError(cause);
    toast(error.message);
    return;
  }
  const run: ImportRun = { phase: "working", overSsh, remote, id: task.id, needsTyping: false, result: "", reason: "", files: 0 };
  onPhase(run);
  if (!overSsh) {
    const typed = await typeWhenAsked(task, IMPORT_PROMPT, password, signal);
    if (typed === "aborted") return;
    if (typed === "unseen" || typed === "unsafe") {
      run.needsTyping = true;
      activity.reveal(task.id);
      onPhase(run);
    }
  }
  if (signal.aborted) return;
  const outcome = await task.done;
  if (!overSsh && !run.needsTyping) markStale();
  if (signal.aborted) return;
  const machine: W.ImportState | null = await read();
  Object.assign(run, {
    phase: "done",
    result: outcome.exit_code === 0 ? "done" : outcome.stopped ? "stopped" : "failed",
    reason: outcome.exit_code === 0 ? "" : reasonOf(task),
    files: machine?.files ?? 0,
  });
  onPhase(run);
}

export function importBanner({
  run,
  tools,
  onReveal,
  onDismiss,
}: {
  run: ImportRun;
  tools: AppContext["tools"];
  onReveal: () => void;
  onDismiss: () => void;
}) {
  const show = button({ label: "Show the console", glyph: "terminal", small: true, onclick: onReveal });
  const close = button({ label: "Dismiss", small: true, tone: "ghost", onclick: onDismiss });
  if (run.phase === "working") {
    return runBanner({
      tone: "",
      busy: true,
      title: run.overSsh ? `Copying from ${run.remote}…` : "Bringing the archive in…",
      text: run.needsTyping
        ? "Type the password in the console to go on."
        : run.overSsh
          ? "The console asks if a sign-in is needed."
          : "It is opened, checked and put in place of the dotfiles folder.",
      actions: [show],
    });
  }
  if (run.result === "done") {
    return runBanner({
      tone: "good",
      title: "The settings are on this machine",
      text: `Your dotfiles folder now holds ${count(run.files, "file", "files")}. They are not in use yet. Applying puts each one where its program looks for it.`,
      actions: [
        button({
          label: "Apply to this machine",
          glyph: "download",
          small: true,
          tone: "primary",
          onclick: () => tools.open(SYNC_PATH, { preset: APPLY_PRESET }),
        }),
        close,
      ],
    });
  }
  return runBanner({
    tone: "bad",
    title: run.result === "stopped" ? "Stopped before it finished" : "Nothing was brought in",
    text: run.reason || "The console has the details.",
    actions: [show, close],
  });
}
