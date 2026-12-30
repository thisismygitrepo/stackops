import { type BrowseState, type BrowseModel, type BrowseFlag, isNarrowed } from "./model";
import { debounce, h } from "../../../../../scripts/dom";
import { searchInput, segmented } from "../../../widgets";
import { plural } from "../../../words";
import { ARRANGEMENTS, LEVELS } from "./words";

const TYPING_PAUSE_MILLISECONDS = 90;
// The properties a command can be filtered by, with the count each chip shows.
const FLAGS: [BrowseFlag, string, (totals: BrowseModel["totals"]) => number][] = [
  ["page", "Shown on a page", (totals) => totals.onPages],
  ["toolbox", "Only in the Toolbox", (totals) => totals.commands - totals.onPages],
  ["plain", "Runs without input", (totals) => totals.plain],
  ["absent", "Not on this install", (totals) => totals.absent],
];

// What narrows and arranges the list: the search box, how the rows are arranged, how far the tree is open, and the chips for the top-level
// collections and for a command's properties. `state` is the page's own: this reads it to paint and changes it on a press, then calls `changed`.
export function createToolbar({ state, changed }: { state: BrowseState; changed(): void }) {
  const search = searchInput({
    placeholder: "Search names, descriptions and options",
    oninput: debounce((value) => {
      state.filters.terms = value.toLowerCase().split(/\s+/).filter(Boolean);
      changed();
    }, TYPING_PAUSE_MILLISECONDS),
  });
  const arrange = segmented(ARRANGEMENTS, (value) => {
    state.arrangement = value;
    changed();
  });
  const levels = segmented(LEVELS, (value) => {
    state.level = value === "all" ? Infinity : Number(value);
    state.toggled.clear();
    changed();
  });
  const levelsLabel = h("label", { class: "stackops-commands-levels" }, h("span", { text: "Open to level" }), levels.element);
  const count = h("span", { class: "count" });
  const chips = h("div", { class: "chip-row stackops-commands-chips" });
  const clear = h("button", { class: "link", type: "button", text: "Show everything", onclick: () => reset() });
  const element = h("div", { class: "stackops-commands-toolbar" }, h("div", { class: "table-bar" }, search.element, arrange.element, levelsLabel, h("span", { class: "spacer" }), count, clear), chips);

  function reset() {
    search.input.value = "";
    state.filters.terms = [];
    state.filters.tops.clear();
    state.filters.flags.clear();
    changed();
  }

  function chip(label: string, amount: number, pressed: boolean, onPress: () => void) {
    return h("button", { class: "chip-button", type: "button", "aria-pressed": String(pressed), onclick: onPress }, h("span", { text: label }), h("b", { text: amount.toLocaleString() }));
  }
  const flip = <T extends string>(set: Set<T>, key: T) => {
    if (!set.delete(key)) set.add(key);
    changed();
  };

  return {
    element, reset,
    focus: () => search.input.focus(),
    setTerm(text: string) {
      search.input.value = text;
      state.filters.terms = text.toLowerCase().split(/\s+/).filter(Boolean);
    },
    // `shown` is how many commands the list holds now.
    paint(model: BrowseModel, shown: number) {
      const narrowed = isNarrowed(state.filters);
      arrange.set(state.arrangement);
      levels.set(state.level === Infinity ? "all" : String(state.level));
      levelsLabel.hidden = state.arrangement !== "tree" || narrowed;
      clear.hidden = !narrowed;
      count.textContent = shown === model.totals.commands ? plural(shown, "command") : `${shown.toLocaleString()} of ${plural(model.totals.commands, "command")}`;
      chips.replaceChildren(
        ...model.tops.map((row) => chip(row.title, row.commands, state.filters.tops.has(row.path), () => flip(state.filters.tops, row.path))),
        h("i", { class: "stackops-commands-chip-gap" }),
        ...FLAGS.filter(([key, , amount]) => amount(model.totals) > 0 && (model.known || key !== "plain")).map(([key, label, amount]) => chip(label, amount(model.totals), state.filters.flags.has(key), () => flip(state.filters.flags, key))),
      );
    },
  };
}
