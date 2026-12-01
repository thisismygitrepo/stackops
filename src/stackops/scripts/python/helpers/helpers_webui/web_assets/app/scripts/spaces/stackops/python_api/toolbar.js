import { debounce, h } from "/assets/scripts/dom.js";
import { searchInput, segmented } from "../../../widgets.js";
import { isNarrowed } from "./model.js";
import { ARRANGEMENTS, KIND_CHIPS, countEntries } from "./words.js";

const TYPING_PAUSE_MILLISECONDS = 120;

// What narrows and arranges the list: the search box, by module or by name, and the chips for the top-level packages, the kinds of entry
// and two properties. `state` is the page's own: this reads it to paint and changes it on a press, then calls `changed`.
export function createToolbar({ state, changed }) {
  const search = searchInput({
    placeholder: "Search names, descriptions and files",
    oninput: debounce((value) => {
      state.filters.terms = value.toLowerCase().split(/\s+/).filter(Boolean);
      changed();
    }, TYPING_PAUSE_MILLISECONDS),
  });
  const arrange = segmented(ARRANGEMENTS, (value) => {
    state.arrangement = value;
    changed();
  });
  const count = h("span", { class: "count" });
  const chips = h("div", { class: "chip-row stackops-api-chips" });
  const clear = h("button", { class: "link", type: "button", text: "Show everything", onclick: () => reset() });
  const element = h("div", { class: "stackops-api-toolbar" }, h("div", { class: "table-bar" }, search.element, arrange.element, h("span", { class: "spacer" }), count, clear), chips);

  function reset() {
    search.input.value = "";
    state.filters.terms = [];
    for (const set of [state.filters.tops, state.filters.kinds, state.filters.flags]) set.clear();
    changed();
  }

  function chip(label, amount, pressed, onPress, mono = false) {
    return h("button", { class: `chip-button${mono ? " mono" : ""}`, type: "button", "aria-pressed": String(pressed), onclick: onPress }, h("span", { text: label }), h("b", { text: amount.toLocaleString() }));
  }
  const flip = (set, key) => {
    if (!set.delete(key)) set.add(key);
    changed();
  };
  const gap = () => h("i", { class: "stackops-api-chip-gap" });

  return {
    element, reset,
    focus: () => search.input.focus(),
    setTerm(text) {
      search.input.value = text;
      state.filters.terms = text.toLowerCase().split(/\s+/).filter(Boolean);
    },
    press(flag) {
      state.filters.flags.add(flag);
    },
    // `shown` is how many entries the list holds now.
    paint(model, shown) {
      const { filters } = state;
      arrange.set(state.arrangement);
      clear.hidden = !isNarrowed(filters);
      count.textContent = shown === model.counts.entries ? countEntries(shown) : `${shown.toLocaleString()} of ${countEntries(model.counts.entries)}`;
      chips.replaceChildren(
        ...model.tops.map((top) => chip(top.name, top.count, filters.tops.has(top.name), () => flip(filters.tops, top.name), true)),
        gap(),
        ...KIND_CHIPS.filter(([kind]) => model.counts.kinds[kind] > 0).map(([kind, label]) => chip(label, model.counts.kinds[kind], filters.kinds.has(kind), () => flip(filters.kinds, kind))),
        gap(),
        ...(model.counts.described > 0 ? [chip("With a description", model.counts.described, filters.flags.has("described"), () => flip(filters.flags, "described"))] : []),
        ...(model.counts.fresh > 0 ? [chip("Not shipped yet", model.counts.fresh, filters.flags.has("fresh"), () => flip(filters.flags, "fresh"))] : []),
      );
    },
  };
}
