import { type Job, pathOf, presetName } from "./words";
import type * as W from "../../../../../api/contracts";
import { h, icon } from "../../../../../scripts/dom";
import { state as app } from "../../../../../scripts/state";
import { button, emojiTile, pill } from "../../../widgets";
import { blurbOf, titleOf } from "../../../words";
import { colourDots } from "./standing";

import type { Receipt } from "./changes";

// One job of the page as a card: what it does, its controls, why they are greyed out when they are, and how its last run went.
// `openForm(path)` opens the command's own form, which has every option the command takes. Returns the card and what fills its parts.
export function jobCard({ job, wide, openForm }: { job: Job; wide: boolean; openForm: (path: string) => void }) {
  const node = app.nodes.get(pathOf(job))!;
  const body = h("div", { class: "sessions-tmux-job-body" });
  const why = h("p", { class: "sessions-tmux-why", hidden: true });
  const said = h("div", { class: "sessions-tmux-said", role: "status", hidden: true });
  const element = h(
    "article",
    { class: `sessions-tmux-job${wide ? " wide" : ""}`, "data-job": job, tabindex: "-1" },
    h(
      "header",
      {},
      emojiTile(node.icon || "✨", node.path, 40),
      h("div", { class: "sessions-tmux-job-title" }, h("h3", { text: titleOf(node) }), h("p", { text: blurbOf(node) })),
      button({ label: "All options", glyph: "sliders", small: true, tone: "ghost", title: "This job as a plain form, with every option its command has", onclick: () => openForm(node.path) }),
    ),
    body,
    why,
    said,
  );
  return {
    element, body,
    // The reason stands in full beside the controls it greys out: a hint on a button would only show under a pointer.
    setReason(text: string) {
      why.hidden = text === "";
      why.replaceChildren(icon("alert", 15), h("span", { text }));
      element.classList.toggle("off", text !== "");
    },
    // `receipt` is `{ tone, parts }`, with the tone "working" while the job runs, or nothing to clear the line.
    setReceipt(receipt: Receipt | null) {
      said.hidden = !receipt;
      if (!receipt) return;
      said.className = `sessions-tmux-said ${receipt.tone}`;
      said.replaceChildren(receipt.tone === "working" ? h("i", { class: "ring" }) : icon(receipt.tone === "good" ? "check" : "alert", 16), h("p", {}, receipt.parts));
    },
  };
}

// The colour presets, each a button with its name and its colours as dots. Made once from the presets the command has; `update` marks the
// one the look's colours equal, which then does nothing when pressed. `suggested` is a preset whoever opened the page asked for: its button
// is ringed, and never pressed for them.
export function createPresetButtons({ presets, onPick }: { presets: W.TmuxPreset[]; onPick: (preset: W.TmuxPreset) => void }) {
  let inUse = "";
  const controls = presets.map((preset: W.TmuxPreset) => {
    const tail = h("span", { class: "sessions-tmux-preset-tail" });
    const control = h("button", { class: "sessions-tmux-preset", type: "button", onclick: () => inUse !== preset.name && onPick(preset) }, colourDots(preset.colours), h("strong", { text: presetName(preset.name) }), tail);
    return { name: preset.name, control, tail };
  });
  return {
    element: h("div", { class: "sessions-tmux-presets" }, controls.map(({ control }) => control)),
    update({ current, off, suggested }: { current: string; off: boolean; suggested: string }) {
      inUse = current;
      for (const { name, control, tail } of controls) {
        const mine = name === current;
        control.classList.toggle("current", mine);
        control.classList.toggle("suggested", suggested === name && !mine && !off);
        control.setAttribute("aria-pressed", String(mine));
        control.disabled = off && !mine;
        tail.replaceChildren(mine ? pill("In use", "good") : h("span", { text: "Use these" }));
      }
    },
  };
}
