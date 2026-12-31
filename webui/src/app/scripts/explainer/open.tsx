import { toast } from "../../../scripts/dom";
import { showDialog } from "../overlays";
import { button } from "../widgets";
import { EXPLAINERS } from "./catalog";
import { readDrawing } from "./drawing";
import { Stage } from "./stage";

let opening: Promise<void> | null = null;

async function showExplainer(name: keyof typeof EXPLAINERS) {
  const entry = EXPLAINERS[name];
  const [{ WORDS }, drawing, renderer] = await Promise.all([
    entry.words(),
    readDrawing(entry.drawing),
    "stage" in entry ? entry.stage() : undefined,
    import("../../styles/explainer.css"),
  ]);
  void showDialog({ label: WORDS.title, size: "explainer" }, close => {
    if ("components" in WORDS && renderer) return <renderer.ArchitectureView words={WORDS} asset={drawing} address={entry.drawing} close={close} />;
    if ("steps" in WORDS) return <Stage words={WORDS} asset={drawing} close={close} />;
    throw new Error("Missing architecture renderer");
  });
}

// Opens the explainer of that name (catalog.ts) in a dialog over the page. A second press while the first is still on its way opens nothing more.
export function openExplainer(name: keyof typeof EXPLAINERS) {
  opening ??= showExplainer(name).finally(() => (opening = null));
  return opening;
}

// The button a page puts in its head for its explainer. A page shows it once: the same drawing is not offered again further down.
export const explainButton = (name: keyof typeof EXPLAINERS, { label = "How it works", small = false } = {}) =>
  button({
    label,
    glyph: "help",
    small,
    title: name === "stackops" ? EXPLAINERS[name].hint : "A drawing of what happens, step by step",
    onclick: () => openExplainer(name).catch((error: Error) => toast(error.message)),
  });
