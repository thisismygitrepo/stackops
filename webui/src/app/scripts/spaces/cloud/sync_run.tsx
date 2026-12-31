import { type ReactNode, useState } from "react";
import { useVisibleInterval } from "../../hooks";
import { formatDuration, icon } from "../../../../scripts/dom";
import { failureIn } from "../security/tools_kit";
import { button } from "../../widgets";
import { plural } from "../../words";
import { reasonIn } from "./sync_problems";
import { details, plainReason } from "./family";
import type { startWatched } from "../security/tools_run";

const POLL_MILLISECONDS = 1500;
// rclone's one line of progress, as the task's console shows it: "1.2 MiB / 5.6 MiB, 22%, 1.2 MiB/s, ETA 3s".
const PROGRESS = /([\d.]+ ?[KMGTP]?i?B) \/ ([\d.]+ ?[KMGTP]?i?B), (\d+)%, [\d.]+ ?[KMGTP]?i?B\/s, ETA (\S+)/g;
// The console keeps a limited number of lines, so past this many the lines counted are no longer all there were.
const COUNTABLE_LINES = 15000;

// What a sync has done so far, read from the console of its task: the files rclone says it copied and deleted, and how far the bytes are.
export function progressIn(text: string) {
  const last = [...text.matchAll(PROGRESS)].at(-1);
  return {
    copied: (text.match(/: Copied \(/g) ?? []).length,
    deleted: (text.match(/: Deleted\s*$/gm) ?? []).length,
    whole: text.split("\n").length < COUNTABLE_LINES,
    share: last ? Number(last[3]) / 100 : null,
    bytes: last ? `${last[1]} of ${last[2]}`.replace(/([KMGTP])iB/g, "$1B") : "",
    left: last && last[4] !== "-" ? `about ${last[4]} left` : "",
  };
}

const doneWords = ({ copied, deleted }: ReturnType<typeof progressIn>) =>
  [copied > 0 && `${plural(copied, "file")} copied`, deleted > 0 && `${plural(deleted, "file")} deleted`].filter(Boolean).join(", ");

// The sync on its way, as a card: how long it has taken, what it has done so far, and the two ways out. `read()` gives the console's text.
// `onShow` closes the sheet, which brings the task into the Activity panel.

export function RunCard({
  title,
  read,
  started,
  onShow,
  onStop,
}: {
  title: string;
  read: () => string;
  started: number;
  onShow: () => void;
  onStop: () => void;
}) {
  const [seconds, setSeconds] = useState(0);
  const [progress, setProgress] = useState<ReturnType<typeof progressIn>>();
  useVisibleInterval(() => setSeconds((Date.now() - started) / 1000), 1000);
  useVisibleInterval(() => setProgress(progressIn(read())), POLL_MILLISECONDS);
  const note = progress ? [doneWords(progress), progress.bytes, progress.left].filter(Boolean).join(" · ") || "Reading both folders" : "Starting";
  return (
    <div className="cloud-sync-run" role="status">
      <i className="ring" />
      <div className="cloud-sync-run-text">
        <strong>{title}</strong>
        <span className="cloud-sync-run-note">{note}</span>
        {progress && progress.share !== null && (
          <span className="cloud-sync-run-meter">
            <i style={{ width: Math.round(progress.share * 100) + "%" }} />
          </span>
        )}
      </div>
      <span className="cloud-sync-run-clock num">{formatDuration(seconds)}</span>
      <div className="cloud-sync-run-actions">
        {button({
          label: "Show the console",
          glyph: "terminal",
          small: true,
          tone: "ghost",
          title: "Closes this and opens the task in the Activity panel",
          onclick: onShow,
        })}
        {button({ label: "Stop", glyph: "stop", small: true, onclick: onStop })}
      </div>
    </div>
  );
}

// How the sync ended, as a card. `end` is `{ ok, stopped, text }`, `twoWay` says both sides were written to, and `actions` are the view's buttons.
export function outcomeCard({
  end,
  seconds,
  twoWay,
  actions,
}: {
  end: Awaited<Awaited<ReturnType<typeof startWatched>>["ended"]>;
  seconds: number;
  twoWay: boolean;
  actions: ReactNode[];
}) {
  const progress = progressIn(end.text);
  const done = doneWords(progress);
  const reason = plainReason(reasonIn(end.text) || failureIn(end.text));
  const words = end.ok
    ? {
        tone: "good",
        title: "The sync is done",
        body: `${progress.whole && done ? `${done} in ${formatDuration(seconds)}.` : progress.whole ? `Nothing needed to move. It took ${formatDuration(seconds)}.` : `It took ${formatDuration(seconds)}.`} The folders are compared again below.`,
      }
    : end.stopped
      ? {
          tone: "bad",
          title: "The sync was stopped",
          body: `${done ? `${done} before it stopped, and that stays as it is.` : "Nothing had been copied or deleted yet."}${twoWay ? " A two-way sync that is stopped part-way can ask to be started over." : ""}`,
        }
      : {
          tone: "bad",
          title: "The sync did not finish",
          body: reason.words || "It gave no reason. The console has everything it printed.",
        };
  return (
    <div className={`cloud-sync-outcome ${words.tone}`} role="status">
      <span className="cloud-sync-outcome-mark">{icon(words.tone === "good" ? "check" : "alert", 20)}</span>
      <div className="cloud-sync-outcome-text">
        <h3>{words.title}</h3>
        <p>{words.body}</p>
        {!end.ok && !end.stopped && details(reason.detail)}
      </div>
      <div className="cloud-sync-outcome-actions">{actions.filter(Boolean)}</div>
    </div>
  );
}
