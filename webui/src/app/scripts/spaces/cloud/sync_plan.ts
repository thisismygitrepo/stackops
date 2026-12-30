import type * as Wire from "../../../../api/contracts";
import { formatClock, h, icon } from "../../../../scripts/dom";
import { button, callout, notice, segmented, skeleton } from "../../widgets";
import { formatBytes, plural } from "../../words";
import { cloudPlace, placeOf, type SyncModel } from "./sync_api";
import { ACTIONS, ACTION_ORDER, countsOf, drawn, pathParts, sizeWords } from "./sync_words";
import { failureOf } from "./sync_problems";

const where = (place: string, cloud: string) => (place === "cloud" ? `in ${cloud}` : "on this computer");
const TALLY_WORDS: Record<Wire.PlanAction, (count: number, there: string) => string> = { add: (count) => plural(count, "new file"), update: (count) => `${plural(count, "file")} replaced`, delete: (count) => `${plural(count, "file")} deleted`, keep: (count, there) => `${plural(count, "file")} only ${there}, left alone` };
const mark = (action: Wire.PlanAction) => h("span", { class: `cloud-sync-mark ${ACTIONS[action].tone}` }, action === "add" || action === "keep" ? icon(ACTIONS[action].mark, 13) : drawn(ACTIONS[action].mark, 13));

// What a sync would do, before it does it: what changes on each side, counted and sized, under the side it happens on; what deserves a second
// look (a newer copy that would be lost, a file changed on both sides); then every file, the ones that cannot be brought back first.
// `onAgain` compares anew, `onStop` gives a comparison up, `onWay(way)` and `onKeeps(place)` change the choice a state calls for, and
// `onRecord(anew)` starts a two-way pair over or goes back to its record.
export function createPlan({ onAgain, onStop, onWay, onKeeps, onRecord }: { onAgain: () => void; onStop: () => void; onWay: (way: SyncModel["way"]) => void; onKeeps: (place: "local" | "cloud") => void; onRecord: (anew: boolean) => void }) {
  const stamp = h("span", { class: "cloud-sync-stamp" });
  const again = button({ label: "Compare again", glyph: "refresh", small: true, tone: "ghost", onclick: onAgain });
  const holder = h("div", { class: "cloud-sync-plan-body" });
  const element = h("section", { class: "cloud-sync-plan" }, h("div", { class: "section-head" }, h("h2", { text: "What a sync would do" }), h("span", { class: "spacer" }), stamp, again), holder);

  function head(compared: boolean) {
    stamp.textContent = compared ? `Compared at ${formatClock(Date.now() / 1000)}` : "";
    again.hidden = !compared;
  }

  function tally(plan: Wire.Plan, model: SyncModel, place: "cloud" | "local") {
    const totals = plan.totals[placeOf(model, "source") === place ? "source" : "target"];
    const rows = ACTION_ORDER.filter((action) => totals[action].count > 0).map((action) => h("div", { class: `cloud-sync-tally-row ${ACTIONS[action].tone}` }, mark(action), h("span", { text: TALLY_WORDS[action](totals[action].count, where(place, model.cloud)) }), h("span", { class: "num", text: sizeWords(totals[action]) })));
    const untouched = model.way === "both" ? "Nothing changes here" : "Nothing changes here. It is only read.";
    return h("div", { class: "cloud-sync-tally", "data-place": place }, h("h3", {}, icon(place === "cloud" ? "globe" : "monitor", 14), h("span", { text: place === "cloud" ? `In ${model.cloud}` : "On this computer" })), rows.length > 0 ? rows : h("p", { class: "cloud-sync-tally-none", text: untouched }));
  }

  function changeList(plan: Wire.Plan, model: SyncModel, counts: ReturnType<typeof countsOf>) {
    let tab = "all";
    const rows = h("div", { class: "cloud-sync-changes", role: "list" });
    const kinds = ACTION_ORDER.filter((action) => counts[action] > 0);
    const chip = (id: string, label: string, count: number) => h("button", { class: "chip-button", type: "button", "data-tab": id, onclick: () => ((tab = id), paint()) }, h("span", { text: label }), h("b", { text: count.toLocaleString() }));
    const tabs = h("div", { class: "chip-row" }, kinds.length > 1 && chip("all", "All", counts.all + counts.keep), kinds.map((action) => chip(action, ACTIONS[action].tab, counts[action])));
    const row = (change: Wire.PlanChange) => {
      const place = placeOf(model, change.side);
      return h(
        "div",
        { class: `cloud-sync-change ${ACTIONS[change.action].tone}`, role: "listitem" },
        mark(change.action),
        h("span", { class: "cloud-sync-change-path", title: change.path }, pathParts(change.path)),
        change.loses_newer && h("span", { class: "pill warn", title: "The copy that would be replaced is the newer of the two", text: "Newer copy lost" }),
        h("span", { class: "cloud-sync-change-where" }, icon(place === "cloud" ? "globe" : "monitor", 13), h("span", { text: `${ACTIONS[change.action].one} ${where(place, model.cloud)}` })),
        h("span", { class: "cloud-sync-change-size num", text: change.size === null ? "" : formatBytes(change.size) }),
      );
    };
    function paint() {
      rows.replaceChildren(...plan.changes.filter((change) => tab === "all" || change.action === tab).map(row));
      for (const item of tabs.children) item.setAttribute("aria-pressed", String(item.getAttribute("data-tab") === tab));
    }
    paint();
    return [tabs, rows, plan.left_out > 0 && h("p", { class: "cloud-sync-idle" }, icon("info", 15), h("span", { text: `The list shows the first ${plural(plan.changes.length, "file")}. The counts above are of all ${(plan.changes.length + plan.left_out).toLocaleString()}.` }))];
  }

  // The first two-way sync of a pair brings both sides together, and where a file differs one side's copy is kept: the person says which.
  function firstNote(model: SyncModel, counts: ReturnType<typeof countsOf>) {
    const keeps = segmented([["local", "On this computer"], ["cloud", `In ${model.cloud}`]], onKeeps);
    keeps.set(model.cloudFirst ? "cloud" : "local");
    return callout({
      tone: "", title: model.anew ? "This pair is started over" : "First two-way sync of this pair",
      text: `Both sides are brought together and nothing is deleted: a file on one side only is copied to the other.${model.anew ? " A file deleted on one side since the last sync comes back." : ""}`,
      extra: h("div", {},
        counts.update > 0 && h("div", { class: "cloud-sync-keeps" }, h("span", { text: `${plural(counts.update, "file")} ${counts.update === 1 ? "differs" : "differ"}. Keep the copy` }), keeps.element),
        model.anew && button({ label: "Use its record instead", small: true, onclick: () => onRecord(false) }),
      ),
    });
  }

  function matchNotice(plan: Wire.Plan, model: SyncModel) {
    const kept = plan.totals.target.keep.count;
    const target = placeOf(model, "target");
    if (plan.first) return notice({ glyph: "check", tone: "good", title: "Both folders hold the same files", body: "Starting the two-way sync only makes its record, so that later changes on either side can be told apart." });
    if (kept > 0) return notice({ glyph: "check", tone: "good", title: "Nothing to send", body: `Every file is already ${where(target, model.cloud)}. ${plural(kept, "file")} that ${kept === 1 ? "is" : "are"} only ${where(target, model.cloud)} ${kept === 1 ? "stays as it is" : "stay as they are"}.` });
    return notice({ glyph: "check", tone: "good", title: "Both folders match", body: plan.same === null ? "Nothing changed on either side since the last sync." : `${plural(plan.same, "file")}, the same on both sides.` });
  }

  function show(plan: Wire.Plan, model: SyncModel) {
    const counts = countsOf(plan);
    const target = placeOf(model, "target");
    const lost = plan.loses_newer;
    head(true);
    holder.replaceChildren(
      ...[
        plan.first && firstNote(model, counts),
        counts.all === 0 && plan.conflict_count === 0 && matchNotice(plan, model),
        (counts.all > 0 || plan.conflict_count > 0) && h("div", { class: "cloud-sync-tallies" }, tally(plan, model, "local"), h("span"), tally(plan, model, "cloud")),
        lost > 0 && callout({ tone: "warn", title: `${plural(lost, "file")} would lose ${lost === 1 ? "its" : "their"} newer copy`, text: `${lost === 1 ? "It is" : "They are"} newer ${where(target, model.cloud)} than the copy that replaces ${lost === 1 ? "it" : "them"}. Look for the mark in the list.` }),
        plan.conflict_count > 0 && callout({ tone: "warn", title: `${plural(plan.conflict_count, "file")} changed on both sides`, text: `Both copies are kept under new names, ending in .conflict1 and .conflict2, on both sides: ${plan.conflicts.slice(0, 4).join(", ")}${plan.conflict_count > 4 ? ` and ${plan.conflict_count - 4} more` : ""}.` }),
        plan.target_new && callout({ tone: "", title: `The folder is not ${where(target, model.cloud)} yet`, text: "The sync makes it." }),
        ...(counts.all + counts.keep > 0 ? changeList(plan, model, counts) : []),
        counts.all > 0 && plan.same !== null && plan.same > 0 && h("p", { class: "cloud-sync-idle" }, icon("check", 15), h("span", { text: `${plural(plan.same, "other file")} ${plan.same === 1 ? "is" : "are"} the same on both sides.` })),
      ].filter((part) => part !== false),
    );
  }

  return {
    element, show,
    // While a sync runs the plan it was started from stays on show, and nothing is compared.
    lock: (on: boolean) => (again.disabled = on),
    idle(text: string, offer: boolean = false) {
      head(false);
      holder.replaceChildren(h("p", { class: "cloud-sync-idle" }, icon("info", 15), h("span", { text }), offer && button({ label: "Compare", glyph: "refresh", small: true, onclick: onAgain })));
    },
    busy() {
      head(false);
      holder.replaceChildren(
        h("div", { class: "cloud-sync-busy", role: "status" }, h("i", { class: "ring" }), h("div", {}, h("strong", { text: "Comparing the two folders" }), h("span", { text: "Both sides are read. Nothing is changed." })), button({ label: "Stop", glyph: "stop", small: true, onclick: onStop })),
        ...skeleton(2, "row"),
      );
    },
    fail(error: Error, model: SyncModel) {
      const failure = failureOf(error, model, cloudPlace(model));
      head(false);
      holder.replaceChildren(
        notice({
          glyph: failure.glyph, tone: failure.tone, title: failure.title, body: failure.body,
          action: h(
            "div",
            { class: "dialog-actions" },
            failure.way && button({ label: failure.wayLabel, tone: "primary", small: true, onclick: () => onWay(failure.way!) }),
            failure.startOver && button({ label: "Start this pair over", small: true, title: "Brings both sides together again and makes a new record. Nothing is deleted.", onclick: () => onRecord(true) }),
            button({ label: "Try again", glyph: "refresh", small: true, onclick: onAgain }),
          ),
        }),
      );
    },
  };
}
