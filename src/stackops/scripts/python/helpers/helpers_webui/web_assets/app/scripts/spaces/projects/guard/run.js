import { h, toast } from "/assets/scripts/dom.js";
import { consoleText } from "../../../console_session.js";
import { confirmAction } from "../../../overlays.js";
import { button } from "../../../widgets.js";
import { outcomeCard } from "../../security/tools_run.js";
import { failureWords, jobCard, startJob } from "../job.js";
import { PATHS, shownPath } from "../words.js";
import { OUTCOMES } from "./words.js";

// What the button says for the plan as it stands, and whether the run it starts overwrites one side.
export function actionOf({ target, choices }) {
  if (target.state === "Missing") return { label: "Bring it back from the cloud", risky: false };
  if (choices.mode === "overwrite-local") return { label: "Replace this folder", risky: true };
  if (choices.mode === "overwrite-remote") return { label: "Replace the cloud copy", risky: true };
  return { label: choices.create ? "Create the encrypted copy" : "Sync now", risky: false };
}

// The question before a run that overwrites a side or makes the first copy. A plain sync of a copy that is there asks nothing.
function question({ target, choices, cloud, locked }) {
  const place = `${cloud}:${target.remote_path}`;
  if (choices.mode === "overwrite-local") return { title: `Replace “${target.name}” with its cloud copy?`, body: `${shownPath(target.path)} is replaced with the copy in ${place}. The folder as it is now is kept beside it as a backup, and anything that was never uploaded is only in that backup afterwards.`, confirm: "Replace this folder", tone: "danger" };
  if (choices.mode === "overwrite-remote") return { title: `Replace the cloud copy of “${target.name}”?`, body: `Work that is not committed yet is committed first. The copy in ${place} is then replaced with this folder, and what is only in the cloud copy is gone after that.`, confirm: "Replace the cloud copy", tone: "danger" };
  if (choices.create) return { title: `Create an encrypted copy of “${target.name}”?`, body: `The repository is packed, encrypted ${locked ? "with the password you typed" : "for this machine's GPG key"} and uploaded to ${place}. Work that is not committed yet is committed first.`, confirm: "Create the copy", tone: "primary" };
  return null;
}

// Runs the plan. With this machine's GPG key it is the command as a task in the Activity panel, where it can ask what to do at a conflict.
// With a typed password it runs on the server and is watched here, so the password is in no command line (`job.js`).
// `onDone()` is told when the run is over, however it ended.
export async function runGuard({ context, target, choices, lock, holder, onDone }) {
  const { activity } = context;
  const cloud = choices.cloud || target.cloud;
  const locked = lock.method() === "password";
  const asked = question({ target, choices, cloud, locked });
  if (asked && !(await confirmAction(asked))) return;
  const title = `${target.state === "Missing" ? "Bring back" : "Sync"} ${target.name}`;
  const dismiss = button({ label: "Dismiss", small: true, tone: "ghost", onclick: () => holder.replaceChildren() });
  const good = (word) => outcomeCard({ tone: "good", title: OUTCOMES[word] ?? "The sync finished", body: `${shownPath(target.path)} and its copy in ${cloud}.`, actions: [dismiss] });
  if (locked) {
    let job = null;
    const card = jobCard({ title, note: "Packing, encrypting and copying take a while for a large repository", onStop: () => job?.stop().catch((error) => toast(error.message)) });
    holder.replaceChildren(card.element);
    try {
      job = await startJob({ job: "guard", repo: target.path, cloud: choices.cloud, mode: choices.mode, on_conflict: choices.onConflict, message: choices.message, gitignore: choices.gitignore, create_remote: choices.create, password: lock.password() }, card.write);
      const end = await job.ended;
      card.end();
      if (end.exit_code === 0) lock.clear();
      else card.fold.open = true;
      holder.prepend(end.exit_code === 0 ? good(end.result) : outcomeCard({ tone: "bad", title: end.stopped ? "The sync was stopped" : "The sync did not finish", body: end.stopped ? "What it had done by then stays done. Look again to see where both sides stand." : failureWords(end.output), actions: [dismiss] }));
      if (end.exit_code !== 0 && /rejected by GPG/.test(end.output)) lock.select();
    } catch (error) {
      card.end();
      holder.replaceChildren(outcomeCard({ tone: "bad", title: "The sync did not start", body: error.message, actions: [dismiss] }));
    }
    return onDone();
  }
  const runArguments = [
    ...PATHS.guard.split(" "), target.path, "--mode", choices.mode, ...(choices.mode === "merge" ? ["--on-conflict", choices.onConflict] : []), ...(choices.cloud ? ["--cloud", choices.cloud] : []),
    ...(choices.message ? [`--message=${choices.message}`] : []), ...(choices.gitignore ? ["--gitignore", choices.gitignore] : []), ...(choices.create ? ["--create-remote"] : []),
  ];
  const task = await activity.start({ title, emoji: "🔐", arguments: runArguments, interactive: true, reveal: true }).catch((error) => toast(error.message));
  if (!task) return;
  holder.replaceChildren(h("div", { class: "sec-run", role: "status" }, h("i", { class: "ring" }), h("div", { class: "sec-run-text" }, h("strong", { text: title }), h("span", { class: "sec-run-note", text: "It is running in the Activity panel, where it asks if it needs an answer." })), h("div", { class: "sec-run-actions" }, button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => activity.reveal(task.id) }))));
  const summary = await task.done;
  const said = consoleText(task.terminal);
  const show = button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => activity.reveal(task.id) });
  holder.replaceChildren(
    summary.exit_code === 0
      ? good(said.match(/Guard repository ([\w-]+):/)?.[1])
      : outcomeCard({ tone: "bad", title: summary.stopped ? "The sync was stopped" : "The sync did not finish", body: summary.stopped ? "What it had done by then stays done. Look again to see where both sides stand." : failureWords(said), actions: [show, dismiss] }),
  );
  onDone();
}
