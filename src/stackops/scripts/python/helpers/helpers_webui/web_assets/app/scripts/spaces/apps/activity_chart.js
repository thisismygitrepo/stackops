import { h } from "/assets/scripts/dom.js";
import { BANDS, QUIET_BANDS, appCount } from "./activity_words.js";

// The bar above the list: the apps on show as one whole, split by how long ago their last commit was. The names under it say what each part
// stands for and how many apps it holds. A part and its name are both buttons that narrow the list to that step, and several can be on at
// once. `bands` is the page's own set of the steps that are on.
export function createChart({ bands, onChange }) {
  function toggle(id) {
    if (!bands.delete(id)) bands.add(id);
    onChange();
  }

  const parts = BANDS.map((band) => {
    const count = h("b");
    return {
      band, count,
      segment: h("button", { class: "apps-activity-part", type: "button", "data-band": band.id, onclick: () => toggle(band.id) }),
      chip: h("button", { class: "chip-button", type: "button", "aria-pressed": "false", onclick: () => toggle(band.id) }, h("i", { class: "apps-activity-swatch", "data-band": band.id }), h("span", { text: band.label }), count),
    };
  });
  const quietOn = () => bands.size === QUIET_BANDS.length && QUIET_BANDS.every((id) => bands.has(id));
  const quietCount = h("b");
  // One press for the question most people come with. It is the last two steps together.
  const quiet = h(
    "button",
    {
      class: "chip-button apps-activity-quiet", type: "button", "aria-pressed": "false", title: "Only the apps whose last commit is more than a year old",
      onclick: () => {
        const on = quietOn();
        bands.clear();
        if (!on) for (const id of QUIET_BANDS) bands.add(id);
        onChange();
      },
    },
    h("span", { text: "Quiet for over a year" }),
    quietCount,
  );
  const bar = h("div", { class: "apps-activity-bar", role: "group", "aria-label": "The apps on show by how long ago their last commit was" }, parts.map((part) => part.segment));
  const element = h("div", { class: "apps-activity-chart" }, bar, h("div", { class: "chip-row apps-activity-legend" }, parts.map((part) => part.chip), h("span", { class: "apps-activity-rule" }), quiet));

  function paint(counts) {
    const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
    bar.classList.toggle("empty", total === 0);
    for (const { band, segment, chip, count } of parts) {
      const amount = counts[band.id];
      const pressed = bands.has(band.id);
      const said = `${band.label}: ${appCount(amount)}${total > 0 ? `, ${Math.round((amount / total) * 100)}% of the ones on show` : ""}`;
      segment.hidden = amount === 0;
      segment.style.flexGrow = String(amount);
      segment.title = said;
      segment.setAttribute("aria-label", said);
      segment.setAttribute("aria-pressed", String(pressed));
      segment.classList.toggle("faded", bands.size > 0 && !pressed);
      chip.setAttribute("aria-pressed", String(pressed));
      chip.classList.toggle("zero", amount === 0 && !pressed);
      count.textContent = amount.toLocaleString();
    }
    quiet.setAttribute("aria-pressed", String(quietOn()));
    quietCount.textContent = QUIET_BANDS.reduce((sum, id) => sum + counts[id], 0).toLocaleString();
  }

  return { element, paint };
}
