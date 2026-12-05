import { formatClock, h, icon, toast } from "/assets/scripts/dom.js";
import { agentButton } from "../../agent_ask.js";
import { staleKeeper } from "../../data.js";
import { olderServer, orRestart } from "../../server_restart.js";
import { button, notice, skeleton } from "../../widgets.js";
import { relativeTime } from "../../words.js";
import { resultCard } from "./check/result.js";
import { FILES_ONLY, PATH, readRuns, readState, verdictOf } from "./check/words.js";
import { partHead } from "./kit.js";
import { areaOf } from "./words.js";

const AREA = areaOf("check");
const ABOUT = "Runs `devops self check-webui`: it reads every script and stylesheet of this web UI, then opens every page and view in a hidden browser, on a server of its own with an empty home folder, and lists what did not load.";

// This view's stylesheet comes with the view, on its first visit, the way its script does. The view waits for it, so it is never drawn bare.
const STYLES = "/assets/app/styles/stackops_check.css";
if (!document.querySelector(`link[href="${STYLES}"]`)) await new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));

// How the last check went, for the view's card on the page.
export async function glance() {
  const { result } = await readState();
  if (!result) return { text: "Not run on this machine yet", tone: "" };
  const verdict = verdictOf(result);
  return { text: `${verdict.text}, ${relativeTime(result.started_at)}`, tone: verdict.tone };
}

// Web UI check, at #/tools/devops/self/check: the view of `devops self check-webui`. It shows what the last check found, problems first,
// and runs the check as a task with one press. Arriving here starts nothing: a check takes a few minutes and opens a browser of its own.
export function createPart({ activity, tools }) {
  let state = null;
  let runs = { live: null, ended: null };
  let starting = false;

  const everything = button({ label: "Check everything", glyph: "play", tone: "primary", title: "Reads the files, then opens every page and view. Takes a few minutes.", onclick: () => run([]) });
  const filesOnly = button({ label: "Files only", glyph: "code", title: "Reads the scripts and stylesheets without opening a page. Takes about a second.", onclick: () => run([FILES_ONLY]) });
  const above = h("div", { class: "stackops-check-above" });
  const body = h("div", { class: "stackops-check-body" }, skeleton(1, "card"));
  const element = h(
    "div",
    { class: "stackops-check", hidden: true },
    partHead({
      title: AREA.title,
      lede: "Reads every file of this web UI, then opens every page and view in a hidden browser, on a server of its own with an empty home folder. Your settings, vault and browsers are left alone.",
      actions: [
        agentButton(activity, { title: AREA.title, about: ABOUT, commands: AREA.commands, ideas: ["What does this problem mean, and which file is it in?", "Fix the problems the last check found."] }),
        button({ label: "All options", glyph: "sliders", tone: "ghost", title: "The command's own form, where another copy of the web UI's files can be named", onclick: () => tools.open(PATH, { plain: true }) }),
        filesOnly,
        everything,
      ],
    }),
    above,
    body,
  );

  const remark = (tone, glyph, ...words) => h("p", { class: `stackops-check-remark ${tone}` }, icon(glyph, 15), h("span", {}, ...words));
  const strip = (tone, mark, title, text, action) => h("div", { class: `stackops-check-strip ${tone}` }, mark, h("div", {}, h("strong", { text: title }), h("p", { text })), action);

  // The newest check that ended without leaving a result: it was stopped, or it broke before it could write one.
  function unfinished() {
    const { ended } = runs;
    if (!ended || (!ended.stopped && [0, 1].includes(ended.exit_code))) return null;
    if (state.result && state.result.started_at + state.result.seconds >= ended.started_at) return null;
    const older = state.result ? " What is shown below is from the check before it." : "";
    return strip("", icon("alert", 18), ended.stopped ? "The last check was stopped" : "The last check broke off", `It ended at ${formatClock(ended.finished_at)} without a result.${older}`, button({ label: "Show what happened", glyph: "terminal", small: true, onclick: () => activity.reveal(ended.id) }));
  }

  function paint() {
    const busy = starting || runs.live !== null;
    everything.disabled = busy || !state || !state.browser;
    filesOnly.disabled = busy || !state || !state.node;
    if (!state) return;
    above.replaceChildren(
      ...[
        !state.browser &&
          remark("warn", "alert", `${state.browser_program} is not installed on this machine, so the pages cannot be opened and only the files can be checked. `, h("a", { class: "link", href: `#/apps/${state.browser_program}`, text: `Install ${state.browser_program}` }), ", then check everything."),
        !state.node && remark("warn", "alert", "Node.js is not installed on this machine, so the scripts cannot be read. Install it, then check the files."),
        busy && strip("working", h("i", { class: "ring" }), "Checking the web UI", "It runs in the Activity panel, where you can watch it and stop it.", runs.live && button({ label: "Show progress", glyph: "terminal", small: true, onclick: () => activity.reveal(runs.live.id) })),
        !busy && unfinished(),
        state.result_problem && remark("warn", "alert", state.result_problem),
      ].filter(Boolean),
    );
    body.replaceChildren(
      state.result
        ? resultCard(state.result)
        : notice({ glyph: "info", title: "No check has run on this machine yet", body: "Check everything to see whether every page and view loads. The result stays here until the next check." }),
    );
  }

  async function run(flags) {
    if (starting || runs.live) return;
    starting = true;
    paint();
    try {
      await activity.start({ title: flags.length ? "Check the web UI's files" : "Check the web UI", emoji: AREA.emoji, arguments: [...PATH.split(" "), ...flags], interactive: false, reveal: true });
    } catch (error) {
      toast(error.message);
    }
    starting = false;
    await keeper.load();
  }

  // Read on every visit and after every task that ends, which is when a check that was running has left its result.
  async function load() {
    try {
      [state, runs] = await Promise.all([readState(), readRuns()]);
    } catch (error) {
      keeper.spoil();
      const stale = (error.status === 404 || error.status === 405) && !error.payload?.error;
      body.replaceChildren(notice({ glyph: "alert", tone: "bad", title: stale ? "Restart the web UI to see this" : "The last check could not be read", body: stale ? olderServer() : error.message, action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: () => keeper.load() })) }));
      return;
    }
    paint();
  }

  const keeper = staleKeeper(element, load);
  return { element, show: () => keeper.load() };
}
