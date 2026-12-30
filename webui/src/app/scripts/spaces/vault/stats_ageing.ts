import { type Stats, type StatsSecret, type shape } from "./stats_model";
import { h, icon } from "../../../../scripts/dom";
import { plural } from "../../words";
import { createAgeingList } from "./stats_ageing_list";
import { STANDINGS, bucketTitle, dayWords, rotationWords, secretWords, standingWords } from "./stats_words";
import { mark } from "./tools_kit";

type Ageing = { model: ReturnType<typeof shape>; view: Stats };
type Choice = { kind: "bucket" | "standing"; id: string };

const DOTS_AT_MOST = 24;

// The sentence the section opens with: the most pressing thing about replacement, whatever it is.
function verdictOf({ standings, secrets }: Stats, soonDays: number) {
  const first = secrets[0];
  if (standings.due > 0) {
    const more = standings.soon > 0 ? ` ${standings.soon} more ${standings.soon === 1 ? "comes" : "come"} due within ${soonDays} days.` : "";
    return { tone: "bad", title: `${plural(standings.due, "secret")} ${standings.due === 1 ? "is" : "are"} overdue for replacement`, body: `${standings.due === 1 ? "It has" : "The longest has"} waited ${plural(-first.left, "day")} past its own interval.${more}` };
  }
  if (standings.soon > 0) {
    return { tone: "warn", title: `${plural(standings.soon, "secret")} ${standings.soon === 1 ? "comes" : "come"} due within ${soonDays} days`, body: `Nothing is overdue. The first is ${secretWords(first)}, ${first.left === 0 ? "due today" : `in ${plural(first.left, "day")}`}.` };
  }
  if (standings.fine > 0) return { tone: "good", title: "Nothing is due for replacement", body: `The next one comes due in ${plural(first.left, "day")}: ${secretWords(first)}.` };
  return {
    tone: "note", title: "No secret is on a replacement schedule",
    body: "A secret that records the day it was last replaced and how often that should happen shows here when it is due. Replace one to start its record.",
  };
}

// When the secrets are due for replacement: a verdict, how all of them stand, a timeline of the ones on a schedule, and the list behind it.
// A press on a standing or on a column of the timeline narrows the list to it; a second press shows every secret again.
export function createAgeing({ onShow, onReplace }: { onShow(row: StatsSecret): void; onReplace(row: StatsSecret): void }) {
  const verdict = h("header", { class: "vault-stats-verdict" });
  const split = h("div", { class: "vault-stats-split", role: "img" });
  const legend = h("div", { class: "vault-stats-legend" });
  const timeline = h("div", { class: "vault-stats-timeline" });
  const list = createAgeingList({ onShow, onReplace, onClear: () => choose(null) });
  const element = h("section", { class: "vault-stats-card vault-stats-ageing" }, verdict, h("div", { class: "vault-stats-standing" }, split, legend), timeline, list.element);
  let shown: Ageing;
  // What the list is narrowed to: a standing or a column of the timeline, by its id.
  let chosen: Choice | null = null;

  // The buttons are drawn afresh on every choice, so the one that was pressed is given the focus back.
  function choose(next: Choice | null) {
    chosen = next && chosen?.kind === next.kind && chosen.id === next.id ? null : next;
    paint();
    if (next) element.querySelector<HTMLElement>(`[data-pick="${next.kind}:${next.id}"]`)?.focus({ preventScroll: true });
  }

  function column(bucket: Stats["buckets"][number]) {
    const count = bucket.rows.length;
    const dots = bucket.rows.slice(0, count > DOTS_AT_MOST ? DOTS_AT_MOST - 1 : DOTS_AT_MOST).map((row) => h("i", { title: `${secretWords(row)}: ${rotationWords(row).text.toLowerCase()}` }));
    const says = count === 0 ? `${bucketTitle(bucket)}: none` : `${bucketTitle(bucket)}: ${plural(count, "secret")}. Press to list ${count === 1 ? "it" : "them"}.`;
    return h(
      "button",
      {
        class: `vault-stats-bucket ${bucket.tone}`, type: "button", disabled: count === 0, "data-pick": `bucket:${bucket.id}`, "aria-pressed": String(chosen?.kind === "bucket" && chosen.id === bucket.id), title: says, "aria-label": says,
        onclick: () => choose({ kind: "bucket", id: bucket.id }),
      },
      h("span", { class: "vault-stats-dots" }, dots, count > DOTS_AT_MOST && h("em", { text: `+${count - dots.length}` })),
      h("b", { class: "num", text: count === 0 ? "" : String(count) }),
      h("span", { text: bucket.label }),
    );
  }

  function paint() {
    const { view, model } = shown;
    const { standings, secrets, buckets } = view;
    const found = verdictOf(view, model.soonDays);
    // What is late or nearly so is marked with a clock in the kit's own shape: its cross would say something failed.
    const sign = found.tone === "bad" || found.tone === "warn" ? h("span", { class: `vault-tools-mark ${found.tone}` }, icon("clock", 22)) : mark(found.tone, 22);
    verdict.replaceChildren(sign, h("div", {}, h("h2", { text: found.title }), h("p", { text: found.body })));

    // A narrowing that no longer holds anything, after a change of file or a fresh count, is let go.
    const rowsOf = (pick: Choice) => (pick.kind === "standing" ? secrets.filter((row) => row.standing === pick.id) : buckets.find((bucket) => bucket.id === pick.id)!.rows);
    if (chosen && rowsOf(chosen).length === 0) chosen = null;
    const present = STANDINGS.filter((standing) => standings[standing.id] > 0);
    const legendLabel = (standing: typeof STANDINGS[number]) => (standing.id === "soon" ? `Due within ${model.soonDays} days` : standing.label);
    // One standing alone is no split to draw: its line of the legend says it all.
    split.hidden = present.length < 2;
    split.setAttribute("aria-label", `Of ${plural(secrets.length, "secret")}: ${present.map((standing) => `${standings[standing.id]} ${legendLabel(standing).toLowerCase()}`).join(", ")}`);
    split.replaceChildren(...present.map((standing) => h("i", { class: standing.tone, style: `flex-grow:${standings[standing.id]}`, title: `${legendLabel(standing)}: ${standings[standing.id]} of ${plural(secrets.length, "secret")}` })));
    legend.replaceChildren(
      ...present.map((standing) =>
        h(
          "button",
          {
            class: "vault-stats-key", type: "button", "data-pick": `standing:${standing.id}`, "aria-pressed": String(chosen?.kind === "standing" && chosen.id === standing.id),
            title: `${standing.blurb || `Due in ${model.soonDays} days or fewer`}. Press to list ${standings[standing.id] === 1 ? "it" : "them"}.`,
            onclick: () => choose({ kind: "standing", id: standing.id }),
          },
          h("i", { class: standing.tone }),
          h("span", { text: legendLabel(standing) }),
          h("b", { text: String(standings[standing.id]) }),
        ),
      ),
    );

    const scheduled = standings.due + standings.soon + standings.fine;
    timeline.hidden = scheduled === 0;
    if (scheduled > 0) {
      // The plot is as tall as its tallest pile needs, between three marks and the six a pile stacks before it starts another column.
      timeline.style.setProperty("--rows", String(Math.max(3, Math.min(6, Math.max(...buckets.map((bucket) => bucket.rows.length))))));
      timeline.replaceChildren(
        h("span", { class: "vault-stats-axis late", text: "Overdue by" }),
        h("span", { class: "vault-stats-axis now" }, h("strong", { text: "Today" }), h("span", { class: "dim", text: dayWords(model.today).replace(/\s\d{4}$/, "") })),
        h("span", { class: "vault-stats-axis", text: "Due in" }),
        ...buckets.filter((bucket) => bucket.late).map(column),
        h("span", { class: "vault-stats-today" }),
        ...buckets.filter((bucket) => !bucket.late).map(column),
      );
    }

    const several = new Set(secrets.map((row) => row.source)).size > 1;
    const bucket = chosen?.kind === "bucket" && buckets.find((candidate) => candidate.id === chosen?.id);
    const rows = chosen ? rowsOf(chosen) : secrets;
    const heading = !chosen ? `All ${plural(secrets.length, "secret")}, most pressing first` : `${bucket ? bucketTitle(bucket) : legendLabel(standingWords(chosen.id))} · ${plural(rows.length, "secret")}`;
    list.paint({ rows, heading: secrets.length === 1 && !chosen ? "The one secret" : heading, narrowed: Boolean(chosen), several });
  }

  return {
    element,
    paint(given: Ageing) {
      shown = given;
      paint();
    },
    // Narrows the list to a standing, for whoever sends the person here to see those.
    narrow(id: string) {
      chosen = shown && shown.view.standings[id] > 0 ? { kind: "standing", id } : null;
      if (shown) paint();
    },
  };
}
