import type { Activity } from "../../activity";
import { h, icon } from "../../../../scripts/dom";
import { watchWhileVisible } from "../../data";
import { button, copyChip, pathChip } from "../../widgets";
import { outcomeCard, runCard, startWatched } from "../security/tools_run";
import { offerPassword } from "./copy_api";
import { PATH, failureWords, linkIn, progressIn } from "./copy_words";
import type { Lock } from "./copy_lock";

type Watched = Awaited<ReturnType<typeof startWatched>>;
type ReadyCopy = {
  ready: true;
  problem: "";
  verb: string;
  emoji: string;
  title: string;
  running: string;
  lock: Lock | null;
  recap: () => HTMLElement;
  arguments: (passwordPath: string) => string[];
  confirm: { title: string; body: string; confirm: string; tone: string } | null;
  done: { title: string } & ({ where: string; linked: boolean; path?: never } | { path: string; where?: never; linked?: never });
};
export type CopyPlan = ReadyCopy | { ready: false; problem: string };
type CopyActions = { plan: ReadyCopy; sheet: {close(): void}; onAgain: () => void; onBack: () => void };

const PROGRESS_MILLISECONDS = 700;
// What the command prints once the file is in the cloud, before it makes a link: a run that fails after it has uploaded all the same.
const UPLOADED = "Upload completed";

// Starts the copy a plan describes, as a task the sheet watches. A typed password goes to the server first and comes back as a place the
// run reads it from, so it is never in the run's title or among the arguments the Activity panel lists. Where a typed password cannot be
// handed over that way, the command asks for it itself: the task then opens in the Activity panel, and nothing is returned to watch.
export async function startCopy(activity: Activity, plan: ReadyCopy) {
  const typed = plan.lock?.method === "password" && !plan.lock.asked ? plan.lock : null;
  const passwordPath = typed ? (await offerPassword(typed.password)).path : "";
  const runArguments = [...PATH.split(" "), ...plan.arguments(passwordPath)];
  if (plan.lock?.asked) {
    await activity.start({ title: plan.title, emoji: plan.emoji, arguments: runArguments, interactive: true, reveal: true });
    return null;
  }
  return startWatched(activity, { title: plan.title, emoji: plan.emoji, arguments: runArguments });
}

// How a copy ended, as a card: where the thing is now with the next thing to do, or what went wrong in the view's own words.
function outcome({ end, plan, sheet, show, onAgain, onBack }: CopyActions & { end: Awaited<Watched["ended"]>; show: () => void }) {
  const destination = plan.done;
  const upload = destination.where !== undefined;
  const noun = upload ? "upload" : "download";
  const consoleButton = button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", title: "Closes this and opens the task in the Activity panel", onclick: () => (sheet.close(), show()) });
  const another = button({ label: upload ? "Upload another" : "Download another", small: true, onclick: onAgain });
  const done = button({ label: "Done", small: true, tone: "primary", onclick: () => sheet.close() });
  const place = upload && h("p", { class: "sec-outcome-path" }, copyChip(destination.where));
  if (!end.ok && upload && end.text.includes(UPLOADED)) {
    return outcomeCard({ tone: "bad", title: `${plan.done.title}, but no link was made`, body: failureWords(end.text), extra: place, actions: [consoleButton, another, done] });
  }
  if (!end.ok) {
    const stopped = upload ? "Whatever had reached the cloud by then may still be there." : "Nothing was put at the landing place.";
    return outcomeCard({ tone: "bad", title: end.stopped ? `The ${noun} was stopped` : `The ${noun} did not finish`, body: end.stopped ? stopped : failureWords(end.text), actions: [consoleButton, button({ label: "Back to the choices", glyph: "back", small: true, title: "Everything is as you left it, to change and start again", onclick: onBack })] });
  }
  if (!upload) return outcomeCard({ tone: "good", title: plan.done.title, body: "It is at the place below.", extra: h("p", { class: "sec-outcome-path" }, pathChip(destination.path)), actions: [another, done] });
  const link = plan.done.linked ? linkIn(end.text) : "";
  return outcomeCard({
    tone: "good", title: plan.done.title,
    body: link ? "Anyone who has this link can open it." : plan.done.linked ? "The link could not be read here. It is near the end of the console." : "",
    extra: [place, link && h("p", { class: "sec-outcome-path" }, copyChip(link), h("a", { class: "link", href: link, target: "_blank", rel: "noopener noreferrer" }, "Open it", icon("external", 12)))].filter(Boolean),
    actions: [plan.done.linked && !link && consoleButton, another, done],
  });
}

// Shows a run on its way in `holder`, with how far rclone says it is, then how it ended. Resolves once the run is over, with whether the
// thing landed: a copy that worked, or an upload that only failed to make its link.
// `isOpen` says the sheet is still there to show it in: a sheet closed meanwhile has handed the task to the Activity panel.
export async function followCopy({ watched, plan, holder, sheet, isOpen, onAgain, onBack }: CopyActions & { watched: Watched; holder: HTMLElement; isOpen: () => boolean }) {
  const card = runCard({ title: plan.running, onShow: () => sheet.close(), onStop: () => watched.stop() });
  card.say("Getting it ready");
  holder.replaceChildren(card.element);
  const stopProgress = watchWhileVisible(card.element, () => {
    const progress = progressIn(watched.text());
    if (progress === null) return;
    card.say(progress.words);
    card.share(progress.share);
  }, PROGRESS_MILLISECONDS);
  const end = await watched.ended;
  stopProgress();
  card.end();
  if (isOpen()) holder.replaceChildren(outcome({ end, plan, sheet, show: watched.show, onAgain, onBack }));
  return end.ok || (plan.done.where !== undefined && end.text.includes(UPLOADED));
}
