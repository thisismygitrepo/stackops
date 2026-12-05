import { formatClock, h, icon } from "/assets/scripts/dom.js";
import { pathChip, pill } from "../../../widgets.js";
import { plural, relativeTime } from "../../../words.js";
import { KINDS, SOURCES, problemsOf, took, verdictOf } from "./words.js";

const tally = (count, word, tone = "") => h("div", { class: `stackops-check-tally ${tone}` }, h("strong", { text: count.toLocaleString() }), h("span", { text: word }));

// Where a problem is: an address of the app, as a link that goes there, or a file of the web UI with its line.
const place = (where) => (where.startsWith("#/") ? h("a", { class: "link", href: where, text: where }) : h("span", { text: where }));

function problem({ kind, message, places }) {
  return h(
    "li",
    { class: "stackops-check-problem" },
    h("header", {}, pill(KINDS[kind] ?? kind, "bad"), places.length > 1 && h("span", { class: "dim", text: `in ${plural(places.length, "place")}` })),
    h("p", { text: message }),
    h("div", { class: "stackops-check-places" }, places.map(place)),
  );
}

// What the last check found (`webui_check_model.report_payload`): how it went and when, every problem with where it is, then what was checked.
export function resultCard(result) {
  const verdict = verdictOf(result);
  const problems = problemsOf(result);
  const { static: files, browser } = result;
  const visits = browser.visits ?? [];
  const sources = SOURCES.map(([kind, word]) => plural(visits.filter((visit) => visit.kind === kind).length, word)).filter((words) => !words.startsWith("0 "));
  return h(
    "section",
    { class: `stackops-check-result ${verdict.tone}` },
    h(
      "header",
      {},
      icon(result.passed ? "check" : "alert", 20),
      h("h3", { text: verdict.text }),
      h("span", { class: "dim", text: `Checked ${relativeTime(result.started_at)}, at ${formatClock(result.started_at)}. It took ${took(result.seconds)}.` }),
    ),
    problems.length > 0 && h("ul", { class: "stackops-check-problems" }, problems.map(problem)),
    h(
      "div",
      { class: "stackops-check-tallies" },
      tally(files.modules, files.modules === 1 ? "module read" : "modules read"),
      tally(files.stylesheets, files.stylesheets === 1 ? "stylesheet read" : "stylesheets read"),
      browser.ran && tally(visits.length, visits.length === 1 ? "address opened" : "addresses opened"),
      tally(problems.length, problems.length === 1 ? "problem" : "problems", problems.length > 0 ? "bad" : "good"),
    ),
    browser.ran
      ? visits.length > 0 && h("p", { class: "stackops-check-remark" }, icon("info", 15), h("span", { text: `Opened ${sources.join(", ")}.${browser.left_out > 0 ? ` ${plural(browser.left_out, "further link")} on those pages ${browser.left_out === 1 ? "was" : "were"} not followed.` : ""}` }))
      : h("p", { class: `stackops-check-remark ${browser.reason === "no_browser" ? "warn" : ""}` }, icon(browser.reason === "no_browser" ? "alert" : "info", 15), h("span", { text: browser.message })),
    h("p", { class: "stackops-check-folder" }, h("span", { text: "The files that were checked:" }), pathChip(result.assets)),
  );
}
