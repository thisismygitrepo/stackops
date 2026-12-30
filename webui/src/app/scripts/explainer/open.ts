import { h, icon, toast } from "../../../scripts/dom";
import { openDialog } from "../overlays";
import { button, segmented } from "../widgets";
import { EXPLAINERS } from "./catalog";
import { readDrawing } from "./drawing";
import { createStage } from "./stage";

import type { Explanation } from "./catalog";

let opening: Promise<void> | null = null;

async function showExplainer(name: keyof typeof EXPLAINERS) {
  const entry = EXPLAINERS[name];
  const [{ WORDS }, drawing, renderer] = await Promise.all([entry.words(), readDrawing(entry.drawing), "stage" in entry ? entry.stage() : undefined, import("../../styles/explainer.css")]);
  const stage = renderer && "components" in WORDS ? renderer.createStage({ words: WORDS, drawing, address: entry.drawing }) : createStage({ words: WORDS as Explanation, drawing });
  const dialog = openDialog({ label: WORDS.title, size: "explainer" });
  if ("onKey" in stage) dialog.panel.addEventListener("keydown", stage.onKey);
  // An explainer can be told in more than one way (locked with a password, or with a key pair). The choice sits in the head and changes
  // both the drawing and the words.
  const variants = "variants" in WORDS && WORDS.variants;
  const choice = variants && segmented(variants.options, (picked: string) => choose(picked));
  function choose(picked: string) {
    if (choice) choice.set(picked);
    if ("setVariant" in stage) stage.setVariant(picked);
  }
  dialog.body.append(
    h(
      "header",
      { class: "ex-head" },
      h("h2", { text: WORDS.title }),
      "controls" in stage && stage.controls,
      choice && h("div", { class: "ex-pick" }, h("span", { text: variants && variants.label }), choice.element),
      h("button", { class: "icon-btn", type: "button", "aria-label": "Close", title: "Close", onclick: () => dialog.close() }, icon("close", 16)),
    ),
    stage.element,
  );
  if (choice && variants) choose(variants.options[0][0]);
  dialog.closed.then(stage.stop);
}

// Opens the explainer of that name (catalog.ts) in a dialog over the page. A second press while the first is still on its way opens nothing more.
export function openExplainer(name: keyof typeof EXPLAINERS) {
  opening ??= showExplainer(name).finally(() => (opening = null));
  return opening;
}

// The button a page puts in its head for its explainer.
export const explainButton = (name: keyof typeof EXPLAINERS, { label = "Architecture", small = false } = {}) =>
  button({ label, glyph: "help", small, title: name === "stackops" ? EXPLAINERS[name].hint : "A drawing of what happens, step by step", onclick: () => openExplainer(name).catch((error: Error) => toast(error.message)) });
