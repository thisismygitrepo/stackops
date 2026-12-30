import { type DomChild, formatDuration, h, icon } from "../../../../scripts/dom";
import { watchWhileVisible } from "../../data";
import { failureIn } from "../security/tools_kit";
import { button } from "../../widgets";
import { plural } from "../../words";
import { reasonIn } from "./sync_problems";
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
    copied: (text.match(/: Copied \(/g) ?? []).length, deleted: (text.match(/: Deleted\s*$/gm) ?? []).length, whole: text.split("\n").length < COUNTABLE_LINES,
    share: last ? Number(last[3]) / 100 : null, bytes: last ? `${last[1]} of ${last[2]}`.replace(/([KMGTP])iB/g, "$1B") : "", left: last && last[4] !== "-" ? `about ${last[4]} left` : "",
  };
}

const doneWords = ({ copied, deleted }: ReturnType<typeof progressIn>) => [copied > 0 && `${plural(copied, "file")} copied`, deleted > 0 && `${plural(deleted, "file")} deleted`].filter(Boolean).join(", ");

// The sync on its way, as a card: how long it has taken, what it has done so far, and the two ways out. `read()` gives the console's text.
// `onShow` closes the sheet, which brings the task into the Activity panel.
export function runCard({ title, read, onShow, onStop }: { title: string; read: () => string; onShow: () => void; onStop: () => void }) {
  const note = h("span", { class: "cloud-sync-run-note", text: "Starting" });
  const clock = h("span", { class: "cloud-sync-run-clock num" });
  const bar = h("i");
  const meter = h("span", { class: "cloud-sync-run-meter", hidden: true }, bar);
  const started = Date.now();
  const tick = () => (clock.textContent = formatDuration((Date.now() - started) / 1000));
  const poll = () => {
    const progress = progressIn(read());
    note.textContent = [doneWords(progress), progress.bytes, progress.left].filter(Boolean).join(" · ") || "Reading both folders";
    meter.hidden = progress.share === null;
    bar.style.width = `${Math.round((progress.share ?? 0) * 100)}%`;
  };
  tick();
  const element = h(
    "div",
    { class: "cloud-sync-run", role: "status" },
    h("i", { class: "ring" }),
    h("div", { class: "cloud-sync-run-text" }, h("strong", { text: title }), note, meter),
    clock,
    h("div", { class: "cloud-sync-run-actions" }, button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", title: "Closes this and opens the task in the Activity panel", onclick: onShow }), button({ label: "Stop", glyph: "stop", small: true, onclick: onStop })),
  );
  const stopClock = watchWhileVisible(element, tick, 1000);
  const stopProgress = watchWhileVisible(element, poll, POLL_MILLISECONDS);
  return {
    element, seconds: () => (Date.now() - started) / 1000,
    end() {
      stopClock();
      stopProgress();
    },
  };
}

// How the sync ended, as a card. `end` is `{ ok, stopped, text }`, `twoWay` says both sides were written to, and `actions` are the view's buttons.
export function outcomeCard({ end, seconds, twoWay, actions }: { end: Awaited<Awaited<ReturnType<typeof startWatched>>["ended"]>; seconds: number; twoWay: boolean; actions: DomChild[] }) {
  const progress = progressIn(end.text);
  const done = doneWords(progress);
  const words = end.ok
    ? { tone: "good", title: "The sync is done", body: `${progress.whole && done ? `${done} in ${formatDuration(seconds)}.` : progress.whole ? `Nothing needed to move. It took ${formatDuration(seconds)}.` : `It took ${formatDuration(seconds)}.`} The folders are compared again below.` }
    : end.stopped
      ? { tone: "bad", title: "The sync was stopped", body: `${done ? `${done} before it stopped, and that stays as it is.` : "Nothing had been copied or deleted yet."}${twoWay ? " A two-way sync that is stopped part-way can ask to be started over." : ""}` }
      : { tone: "bad", title: "The sync did not finish", body: reasonIn(end.text) || failureIn(end.text) || "It gave no reason. The console has everything it printed." };
  return h(
    "div",
    { class: `cloud-sync-outcome ${words.tone}`, role: "status" },
    h("span", { class: "cloud-sync-outcome-mark" }, icon(words.tone === "good" ? "check" : "alert", 20)),
    h("div", { class: "cloud-sync-outcome-text" }, h("h3", { text: words.title }), h("p", { text: words.body })),
    h("div", { class: "cloud-sync-outcome-actions" }, actions.filter(Boolean)),
  );
}
