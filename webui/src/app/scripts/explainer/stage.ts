import type { DomChild } from "../../../scripts/dom";
import { h, icon } from "../../../scripts/dom";
import { buildParts } from "./panel";

import type { Explanation } from "./catalog";

const PLAY_MILLISECONDS = 3000;

// A drawing with the words that go with it. The drawing marks each step with `data-step` ("1", "2", ...), each place with `data-place` and
// what belongs to one choice with `data-variant`; the words say which places a step lights up. Picking a step lights it in the drawing and
// shows its part in the panel. "all" is the whole picture and "ledger" the table of who holds what.
export function createStage({ words, drawing }: { words: Explanation; drawing: SVGSVGElement }) {
  const parts = buildParts(words);
  const views = [...parts.keys()];
  const buttons = new Map<string, HTMLButtonElement>();
  let shown = "all";
  let timer = 0;

  const viewButton = (view: string, properties: Record<string, string>, ...content: DomChild[]) => {
    const button = h("button", { ...properties, type: "button", "aria-pressed": "false", onclick: () => pick(view) }, ...content);
    buttons.set(view, button);
    return button;
  };
  const playLabel = h("span", { text: "Play" });
  const play = h("button", { class: "ex-chip ex-play", type: "button", onclick: () => (timer ? pick("all") : start()) }, icon("play", 13), playLabel);
  const nav = h(
    "div",
    { class: "ex-nav" },
    viewButton("all", { class: "ex-chip", text: "Whole picture" }),
    words.ledger && viewButton("ledger", { class: "ex-chip", text: words.ledger.title }),
    play,
    h("i", { class: "ex-nav-break" }),
    words.steps.map((step, index: number) => viewButton(String(index + 1), { class: `ex-num ex-tone-${step.tone}`, text: String(index + 1), title: step.name, "aria-label": `Step ${index + 1}, ${step.name}` })),
  );
  const element = h("div", { class: "ex" }, h("div", { class: "ex-figure" }, drawing), h("div", { class: "ex-side" }, nav, h("div", { class: "ex-panel" }, [...parts.values()])));

  function show(view: string) {
    shown = view;
    const step = words.steps[Number(view) - 1];
    element.classList.toggle("has-step", Boolean(step));
    for (const group of drawing.querySelectorAll<SVGElement>("[data-step]")) group.classList.toggle("is-active", group.dataset.step === view);
    for (const place of drawing.querySelectorAll<SVGElement>("[data-place]")) place.classList.toggle("is-on", Boolean(step?.places.includes(place.dataset.place!)));
    for (const [name, part] of parts) part.classList.toggle("is-shown", name === view);
    for (const [name, button] of buttons) button.setAttribute("aria-pressed", String(name === view));
  }

  function stop() {
    clearInterval(timer);
    timer = 0;
    playLabel.textContent = "Play";
  }

  function pick(view: string) {
    stop();
    show(view);
  }

  // Walks the steps in order, then goes back to the whole picture.
  function start() {
    let step = 1;
    show("1");
    playLabel.textContent = "Stop";
    timer = window.setInterval(() => {
      step += 1;
      if (step > words.steps.length) pick("all");
      else show(String(step));
    }, PLAY_MILLISECONDS);
  }

  function setVariant(choice: string) {
    for (const node of element.querySelectorAll<SVGElement>("[data-variant]")) node.classList.toggle("ex-off", node.dataset.variant !== choice);
  }

  // A step is picked in the drawing as well as by its number. A second press on the lit one goes back to the whole picture.
  for (const group of drawing.querySelectorAll<SVGElement>(".ex-step")) {
    const press = () => pick(shown === group.dataset.step ? "all" : group.dataset.step!);
    group.addEventListener("click", press);
    group.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      press();
    });
  }
  nav.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = views[(views.indexOf(shown) + (event.key === "ArrowRight" ? 1 : views.length - 1)) % views.length];
    pick(next);
    buttons.get(next)!.focus();
  });

  show("all");
  return { element, setVariant, stop };
}
