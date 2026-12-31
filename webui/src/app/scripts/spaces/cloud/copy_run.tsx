import { type ReactNode, useState } from "react";
import { useVisibleInterval } from "../../hooks";
import type { Watched } from "./watch";
import type { Activity } from "../../activity";
import { icon } from "../../../../scripts/dom";
import { button, copyChip, pathChip } from "../../widgets";
import { outcomeCard, RunCard, startWatched } from "../security/tools_run";
import { offerPassword } from "./copy_api";
import { PATH, failureWords, linkIn, progressIn } from "./copy_words";
import { details } from "./family";
import type { Lock } from "./copy_lock";

type ReadyCopy = {
  ready: true;
  problem: "";
  verb: string;
  emoji: string;
  title: string;
  running: string;
  lock: Lock | null;
  recap: ReactNode;
  arguments: (passwordPath: string) => string[];
  confirm: { title: string; body: string; confirm: string; tone: string } | null;
  done: { title: string } & ({ where: string; linked: boolean; path?: never } | { path: string; where?: never; linked?: never });
};
export type CopyPlan = ReadyCopy | { ready: false; problem: string };
type CopyActions = { plan: ReadyCopy; close: () => void; onAgain: () => void; onBack: () => void };

const PROGRESS_MILLISECONDS = 700;
// What the command prints once the file is in the cloud, before it makes a link: a run that fails after it has uploaded all the same.
export const UPLOADED = "Upload completed";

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
export function outcome({ end, plan, close, show, onAgain, onBack }: CopyActions & { end: Awaited<Watched["ended"]>; show: () => void }) {
  const destination = plan.done;
  const upload = destination.where !== undefined;
  const noun = upload ? "upload" : "download";
  const consoleButton = button({
    key: "show",
    label: "Show the console",
    glyph: "terminal",
    small: true,
    tone: "ghost",
    title: "Closes this and opens the task in the Activity panel",
    onclick: () => (close(), show()),
  });
  const another = button({ key: "again", label: upload ? "Upload another" : "Download another", small: true, onclick: onAgain });
  const done = button({ key: "done", label: "Done", small: true, tone: "primary", onclick: () => close() });
  const place = upload && <p className="sec-outcome-path">{copyChip(destination.where)}</p>;
  const reason = failureWords(end.text);
  if (!end.ok && upload && end.text.includes(UPLOADED)) {
    return outcomeCard({
      tone: "bad",
      title: `${plan.done.title}, but no link was made`,
      body: reason.words,
      extra: [place, details(reason.detail)],
      actions: [consoleButton, another, done],
    });
  }
  if (!end.ok) {
    const stopped = upload ? "Whatever had reached the cloud by then may still be there." : "Nothing was put at the landing place.";
    return outcomeCard({
      tone: "bad",
      title: end.stopped ? `The ${noun} was stopped` : `The ${noun} did not finish`,
      body: end.stopped ? stopped : reason.words,
      extra: !end.stopped && details(reason.detail),
      actions: [
        consoleButton,
        button({
          key: "back",
          label: "Back to the choices",
          glyph: "back",
          small: true,
          title: "Everything is as you left it, to change and start again",
          onclick: onBack,
        }),
      ],
    });
  }
  if (!upload)
    return outcomeCard({
      tone: "good",
      title: plan.done.title,
      body: "It is at the place below.",
      extra: <p className="sec-outcome-path">{pathChip(destination.path)}</p>,
      actions: [another, done],
    });
  const link = plan.done.linked ? linkIn(end.text) : "";
  return outcomeCard({
    tone: "good",
    title: plan.done.title,
    body: link
      ? "Anyone who has this link can open it."
      : plan.done.linked
        ? "The link could not be read here. It is near the end of the console."
        : "",
    extra: (
      <>
        {place}
        {link && (
          <p className="sec-outcome-path">
            {copyChip(link)}
            <a className="link" href={link} target="_blank" rel="noopener noreferrer">
              Open it{icon("external", 12)}
            </a>
          </p>
        )}
      </>
    ),
    actions: [plan.done.linked && !link && consoleButton, another, done],
  });
}

export function CopyProgress({ title, watched, close }: { title: string; watched: Watched; close: () => void }) {
  const [progress, setProgress] = useState<ReturnType<typeof progressIn>>(null);
  useVisibleInterval(() => {
    const next = progressIn(watched.text());
    if (next && progress?.words !== next.words) setProgress(next);
  }, PROGRESS_MILLISECONDS);
  return <RunCard title={title} onShow={close} onStop={watched.stop} note={progress?.words ?? "Getting it ready"} share={progress?.share ?? null} />;
}
