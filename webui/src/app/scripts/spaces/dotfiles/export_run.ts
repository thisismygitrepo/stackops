import type * as W from "../../../../api/contracts";
import type { Activity } from "../../activity";
import type { ActivityTask } from "../../activity_console";
import { toast } from "../../../../scripts/dom";
import { asError, api } from "../../../../scripts/state";
import { consoleText } from "../../console_session";
import { reasonOf, typeWhenAsked } from "./kit";
import { archivePlace, shareAddress } from "./export_steps";
import { EXPORT_PROMPT } from "./words";
import type { ExportChoice } from "./export_plan";
export interface ExportRun {
  phase: "packing" | "offering" | "done";
  way: ExportChoice["way"];
  remote: string;
  id: string;
  elsewhere: boolean;
  place: string;
  needsTyping: boolean;
  result: "" | "made" | "sent" | "offered" | "failed" | "stopped";
  reason: string;
  stop(): void;
}

const OFFER_POLL_MILLISECONDS = 300;

// Resolves once the command has said the archive is on offer, which it does when its server answers, or once the task has ended.
function offered(task: ActivityTask, address: string, signal: AbortSignal) {
  return new Promise(resolve => {
    let over = false;
    task.done.then(() => (over = true));
    const look = () => {
      if (signal.aborted || over) return resolve(false);
      if (task.terminal && consoleText(task.terminal).includes(`Ready: ${address}`)) return resolve(true);
      setTimeout(look, OFFER_POLL_MILLISECONDS);
    };
    look();
  });
}

// Runs the export command as a task and reports how it stands through `onPhase`. The command asks for the password in its console; the page
// types it there. The task runs out of sight unless it may ask for more, as a sign-in over SSH does. `read` reads the plan again, which is
// how the page learns that the archive is there.
export async function runExport({
  activity,
  plan,
  choice,
  read,
  onPhase,
  signal,
}: {
  signal: AbortSignal;
  activity: Activity;
  plan: W.DotfilesExportPlan;
  choice: ExportChoice;
  read: () => Promise<W.DotfilesExportPlan | null>;
  onPhase: (run: ExportRun) => void;
}) {
  const { way } = choice;
  const password = choice.password;
  const remote = choice.remote.trim();
  const runArguments = [
    "devops",
    "config",
    "dotfiles",
    "export",
    ...(choice.elsewhere ? ["--output", choice.place!.path] : []),
    ...(way === "share" ? ["--serve"] : []),
    ...(way === "ssh" ? ["--ssh", "--remote", remote] : []),
  ];
  let task;
  try {
    task = await activity.start({
      title: way === "ssh" ? `Send dotfiles to ${remote}` : way === "share" ? "Offer dotfiles on the network" : "Make a dotfiles archive",
      emoji: "📤",
      arguments: runArguments,
      interactive: true,
      reveal: way === "ssh",
    });
  } catch (cause) {
    const error = asError(cause);
    toast(error.message);
    return;
  }
  const run: ExportRun = {
    phase: "packing",
    way,
    remote,
    id: task.id,
    elsewhere: choice.elsewhere,
    place: archivePlace(plan, choice),
    needsTyping: false,
    result: "",
    reason: "",
    stop: () => api.stopRun(task.id).catch((error: Error) => toast(error.message)),
  };
  onPhase(run);
  const typed = await typeWhenAsked(task, EXPORT_PROMPT, password, signal);
  if (typed === "aborted") return;
  if (typed === "unseen" || typed === "unsafe") {
    run.needsTyping = true;
    activity.reveal(task.id);
    onPhase(run);
  }
  if (way === "share" && (await offered(task, shareAddress(plan), signal))) {
    run.phase = "offering";
    await read();
    onPhase(run);
  }
  if (signal.aborted) return;
  const outcome = await task.done;
  if (signal.aborted) return;
  const wasOffering = run.phase === "offering";
  run.phase = "done";
  run.result = wasOffering ? "offered" : outcome.exit_code === 0 ? (way === "ssh" ? "sent" : "made") : outcome.stopped ? "stopped" : "failed";
  run.reason = run.result === "failed" ? reasonOf(task) : "";
  await read();
  onPhase(run);
}
