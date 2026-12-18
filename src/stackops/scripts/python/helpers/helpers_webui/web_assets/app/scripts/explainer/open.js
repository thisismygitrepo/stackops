import { h, icon, toast } from "/assets/scripts/dom.js";
import { openDialog } from "../overlays.js";
import { button, segmented } from "../widgets.js";
import { EXPLAINERS } from "./catalog.js";
import { readDrawing } from "./drawing.js";
import { createStage } from "./stage.js";

const STYLES = "/assets/app/styles/explainer.css";
let opening = null;

// The stylesheet comes with the first explainer that is opened, and the dialog waits for it, so a drawing is never shown bare.
function loadStyles() {
  if (document.querySelector(`link[href="${STYLES}"]`)) return Promise.resolve();
  return new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));
}

async function showExplainer(name) {
  const entry = EXPLAINERS[name];
  const [{ WORDS }, drawing, renderer] = await Promise.all([entry.words(), readDrawing(entry.drawing), entry.stage?.(), loadStyles()]);
  const stage = renderer ? renderer.createStage({ words: WORDS, drawing, address: entry.drawing }) : createStage({ words: WORDS, drawing });
  const dialog = openDialog({ label: WORDS.title, size: "explainer" });
  if (stage.onKey) dialog.panel.addEventListener("keydown", stage.onKey);
  // An explainer can be told in more than one way (locked with a password, or with a key pair). The choice sits in the head and changes
  // both the drawing and the words.
  const choice = WORDS.variants && segmented(WORDS.variants.options, (picked) => choose(picked));
  function choose(picked) {
    choice.set(picked);
    stage.setVariant(picked);
  }
  dialog.body.append(
    h(
      "header",
      { class: "ex-head" },
      h("h2", { text: WORDS.title }),
      stage.controls,
      choice && h("div", { class: "ex-pick" }, h("span", { text: WORDS.variants.label }), choice.element),
      h("button", { class: "icon-btn", type: "button", "aria-label": "Close", title: "Close", onclick: () => dialog.close() }, icon("close", 16)),
    ),
    stage.element,
  );
  if (choice) choose(WORDS.variants.options[0][0]);
  dialog.closed.then(stage.stop);
}

// Opens the explainer of that name (catalog.js) in a dialog over the page. A second press while the first is still on its way opens nothing more.
export function openExplainer(name) {
  opening ??= showExplainer(name).finally(() => (opening = null));
  return opening;
}

// The button a page puts in its head for its explainer.
export const explainButton = (name, { label = "Architecture", small = false } = {}) =>
  button({ label, glyph: "help", small, title: EXPLAINERS[name].hint ?? "A drawing of what happens, step by step", onclick: () => openExplainer(name).catch((error) => toast(error.message)) });
