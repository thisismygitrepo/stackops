import { formatDuration, h, icon } from "/assets/scripts/dom.js";
import { request, state } from "/assets/scripts/state.js";
import { markStale } from "../../data.js";
import { button } from "../../widgets.js";
import { API } from "./words.js";

const POLL_MILLISECONDS = 700;

// A run that takes a password typed in the page. The command behind it takes a password only as an option, and an option is part of a command
// line, so such a run is not started as a task: the order goes to the server in the body of one request and from there to the run on its
// input (`projects_jobs.py`). The page watches it here instead of in the Activity panel. `onOutput(text)` hears what it printed so far.
// `ended` resolves with how it ended: `{ exit_code, stopped, output, result }`. Pages read their data again once it is over.
export async function startJob(order, onOutput) {
  let view = await request("POST", `${API}/jobs`, { ...order, base: state.settings.workingDirectory });
  const { id } = view;
  const ended = (async () => {
    while (view.running) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MILLISECONDS));
      view = await request("GET", `${API}/jobs/${id}`);
      onOutput(view.output);
    }
    markStale();
    return view;
  })();
  return { id, ended, stop: () => request("POST", `${API}/jobs/${id}/stop`, {}) };
}

// What a run that failed said about it: the text of the last framed message it printed, or else its last line that names an error. A framed
// message that ends in the name of an error and its sentence is cut down to the sentence.
export function reasonIn(output) {
  const lines = output.split("\n").map((line) => line.trimEnd());
  const top = lines.findLastIndex((line) => line.trimStart().startsWith("╭"));
  if (top >= 0) {
    const framed = lines.slice(top + 1).filter((line) => line.trimStart().startsWith("│")).map((line) => line.replace(/[│❌]/g, "").trim()).filter(Boolean).join(" ");
    if (framed !== "") return framed.match(/(?:^|\s)\w*(?:Error|Exception): (.+)$/)?.[1] ?? framed;
  }
  const marked = lines.findLast((line) => line.includes("❌"));
  return (marked ? marked.slice(marked.indexOf("❌") + 1) : (lines.findLast((line) => line.trim() !== "") ?? "")).trim();
}

// What went wrong, for someone who does not know the command: the reasons it is known to give, in plain words, and any other as it put it.
export function failureWords(output) {
  const flat = output.replace(/[│╭╮╰╯─]/g, " ").replace(/\s+/g, " ");
  if (/rejected by GPG/.test(flat)) return "That password does not open the encrypted copy. Check it and try again.";
  if (/private GPG key rather than the supplied password/.test(flat)) return "This copy is locked for a GPG key, not with a password. Choose the GPG key instead.";
  if (/No matching private key|no secret key/i.test(flat)) return "This machine's GPG key does not open the copy. It was locked with a password, or for the key of another machine.";
  if (/No remote archive exists/.test(flat)) return "The cloud holds no encrypted copy of this repository yet. Nothing was uploaded.";
  if (/Merge Conflict/.test(flat)) return "Both sides changed the same lines, so the merge stopped. This folder was left as it was.";
  return reasonIn(output) || "The command gave no reason.";
}

// Such a run on the page: what is happening and for how long, the way to stop it, and under a fold everything it has printed, which stays
// there once the run is over. `write(text)` takes what it printed so far; `end()` takes the status line away and leaves the fold.
export function jobCard({ title, note, onStop }) {
  const started = Date.now();
  const clock = h("span", { class: "sec-run-clock num" });
  const tick = () => (clock.textContent = formatDuration((Date.now() - started) / 1000));
  const timer = setInterval(tick, 1000);
  tick();
  const log = h("pre", { class: "output" });
  const status = h(
    "div",
    { class: "sec-run", role: "status" },
    h("i", { class: "ring" }),
    h("div", { class: "sec-run-text" }, h("strong", { text: title }), h("span", { class: "sec-run-note", text: note })),
    clock,
    h("div", { class: "sec-run-actions" }, button({ label: "Stop", glyph: "stop", small: true, onclick: onStop })),
  );
  const fold = h("details", { class: "fold projects-job-log" }, h("summary", {}, icon("chevron", 14), "What it prints"), log);
  return {
    element: h("div", { class: "projects-job" }, status, fold),
    fold,
    write(text) {
      const atEnd = log.scrollTop + log.clientHeight >= log.scrollHeight - 8;
      log.textContent = text;
      if (atEnd) log.scrollTop = log.scrollHeight;
    },
    end() {
      clearInterval(timer);
      status.remove();
    },
  };
}
