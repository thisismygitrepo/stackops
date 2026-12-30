import { h, icon } from "../../../../scripts/dom";
import { segmented } from "../../widgets";
import { WAYS, drawn, exactLabel, meaningOf } from "./sync_words";
import type { SyncModel } from "./sync_api";

const FLOW_GLYPHS = { up: () => icon("arrow", 20), down: () => icon("back", 20), both: () => drawn("both", 20) };

// Which way the files go, and what that does: the choice of three, the switch that makes a one-way sync delete as well, and a sentence that
// says the outcome before anything is compared. `flow` is the arrow that stands between the two sides. `onWay(way)` and `onExact(on)` hear a
// choice; `paint(model)` shows what is chosen.
export function createWay({ onWay, onExact }: { onWay: (way: SyncModel["way"]) => void; onExact: (value: boolean) => void }) {
  const picker = segmented(WAYS, onWay);
  picker.element.setAttribute("aria-label", "Which way the files go");
  const flow = h("div", { class: "cloud-sync-flow", "aria-hidden": "true" });
  const sentence = h("p", { class: "cloud-sync-meaning" });
  const exactWords = h("span");
  const exact = h("button", { class: "cloud-sync-exact", type: "button", role: "switch", onclick: () => onExact(exact.getAttribute("aria-checked") !== "true") }, h("i", { class: "switch" }), exactWords);
  const element = h("section", { class: "cloud-sync-way" }, h("div", { class: "cloud-sync-way-bar" }, picker.element, exact), sentence);

  function paint(model: SyncModel) {
    picker.set(model.way);
    flow.dataset.way = model.way;
    flow.replaceChildren(h("i"), h("span", {}, FLOW_GLYPHS[model.way]()), h("i"));
    exact.hidden = model.way === "both";
    exact.setAttribute("aria-checked", String(model.exact));
    exactWords.textContent = exactLabel(model);
    const meaning = meaningOf(model);
    sentence.className = `cloud-sync-meaning ${meaning.tone}`;
    sentence.replaceChildren(icon(meaning.tone === "bad" ? "alert" : "info", 16), h("span", {}, meaning.text, meaning.strong && " ", meaning.strong && h("strong", { text: meaning.strong })));
  }

  return { element, flow, paint };
}
