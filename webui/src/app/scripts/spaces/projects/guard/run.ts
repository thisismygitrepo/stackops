import type * as W from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import type { ActivityTask } from "../../../activity_console";
import { h, toast } from "../../../../../scripts/dom";
import { asError, api } from "../../../../../scripts/state";
import { consoleText } from "../../../console_session";
import { confirmAction } from "../../../overlays";
import { button } from "../../../widgets";
import { outcomeCard } from "../../security/tools_run";
import { removeSecret } from "../lock";
import { PATHS, failureWords, passwordRefused, shownPath } from "../words";
import { OUTCOMES } from "./words";

import type { createPlan } from "./plan";
type Plan = ReturnType<typeof createPlan>;
type Choices = ReturnType<Plan["read"]>;

// What the button says for the plan as it stands, and whether the run it starts overwrites one side.
export function actionOf({ target, choices }: { target: W.GuardTarget; choices: Choices }) {
  if (target.state === "Missing") return { label: "Bring it back from the cloud", risky: false };
  if (choices.mode === "overwrite-local") return { label: "Replace this folder", risky: true };
  if (choices.mode === "overwrite-remote") return { label: "Replace the cloud copy", risky: true };
  return { label: choices.create ? "Create the encrypted copy" : "Sync now", risky: false };
}

// The question before a run that overwrites a side or makes the first copy. A plain sync of a copy that is there asks nothing.
function question({ target, choices, cloud, locked }: { target: W.GuardTarget; choices: Choices; cloud: string; locked: boolean }) {
  const place = `${cloud}:${target.remote_path}`;
  if (choices.mode === "overwrite-local") return { title: `Replace “${target.name}” with its cloud copy?`, body: `${shownPath(target.path)} is replaced with the copy in ${place}. The folder as it is now is kept beside it as a backup, and anything that was never uploaded is only in that backup afterwards.`, confirm: "Replace this folder", tone: "danger" };
  if (choices.mode === "overwrite-remote") return { title: `Replace the cloud copy of “${target.name}”?`, body: `Work that is not committed yet is committed first. The copy in ${place} is then replaced with this folder, and what is only in the cloud copy is gone after that.`, confirm: "Replace the cloud copy", tone: "danger" };
  if (choices.create) return { title: `Create an encrypted copy of “${target.name}”?`, body: `The repository is packed, encrypted ${locked ? "with the password you typed" : "for this machine's GPG key"} and uploaded to ${place}. Work that is not committed yet is committed first.`, confirm: "Create the copy", tone: "primary" };
  return null;
}

// Runs the plan: the command as a task in the Activity panel, where it can ask what to do at a conflict. A typed password is not among the
// task's arguments: the run reads it from a private file (`lock.toArguments()`), which is taken away once the run is over.
// `onDone()` is told when the run is over, however it ended.
export async function runGuard({ context, target, choices, lock, holder, onDone }: { context: AppContext; target: W.GuardTarget; choices: Choices; lock: Plan["lock"]; holder: HTMLElement; onDone: () => void }) {
  const { activity } = context;
  const cloud = choices.cloud || target.cloud;
  const asked = question({ target, choices, cloud, locked: lock.method() === "password" });
  if (asked && !(await confirmAction(asked))) return;
  const title = `${target.state === "Missing" ? "Bring back" : "Sync"} ${target.name}`;
  const dismiss = button({ label: "Dismiss", small: true, tone: "ghost", onclick: () => holder.replaceChildren() });
  const runArguments = [
    ...PATHS.guard.split(" "), target.path, "--mode", choices.mode, ...(choices.mode === "merge" ? ["--on-conflict", choices.onConflict] : []), ...(choices.cloud ? ["--cloud", choices.cloud] : []),
    ...(choices.message ? [`--message=${choices.message}`] : []), ...(choices.gitignore ? ["--gitignore", choices.gitignore] : []), ...(choices.create ? ["--create-remote"] : []),
  ];
  let key: { arguments: string[]; secret: string | null } = { arguments: [], secret: null };
  let task: ActivityTask | null = null;
  try {
    key = await lock.toArguments();
    task = await activity.start({ title, emoji: "🔐", arguments: [...runArguments, ...key.arguments], interactive: true, reveal: true });
  } catch (cause) {
    const error = asError(cause);
    removeSecret(key.secret);
    return holder.replaceChildren(outcomeCard({ tone: "bad", title: "The sync did not start", body: error.message, actions: [dismiss] }));
  }
  const show = () => button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => activity.reveal(task.id) });
  const stop = button({ label: "Stop", glyph: "stop", small: true, onclick: () => api.stopRun(task.id).catch((error: Error) => toast(error.message)) });
  holder.replaceChildren(h("div", { class: "sec-run", role: "status" }, h("i", { class: "ring" }), h("div", { class: "sec-run-text" }, h("strong", { text: title }), h("span", { class: "sec-run-note", text: "It is running in the Activity panel, where it asks if it needs an answer." })), h("div", { class: "sec-run-actions" }, show(), stop)));
  const summary = await task.done;
  removeSecret(key.secret);
  const said = consoleText(task.terminal);
  if (summary.exit_code === 0) lock.clear();
  holder.replaceChildren(
    summary.exit_code === 0
      ? outcomeCard({ tone: "good", title: OUTCOMES[said.match(/Guard repository ([\w-]+):/)?.[1] ?? ""] ?? "The sync finished", body: `${shownPath(target.path)} and its copy in ${cloud}.`, actions: [dismiss] })
      : outcomeCard({ tone: "bad", title: summary.stopped ? "The sync was stopped" : "The sync did not finish", body: summary.stopped ? "What it had done by then stays done. Look again to see where both sides stand." : failureWords(said), actions: [show(), dismiss] }),
  );
  if (summary.exit_code !== 0 && !summary.stopped && passwordRefused(said)) lock.select();
  onDone();
}
