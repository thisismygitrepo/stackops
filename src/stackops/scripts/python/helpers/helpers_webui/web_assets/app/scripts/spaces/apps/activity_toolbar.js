import { h } from "/assets/scripts/dom.js";
import { searchInput, segmented } from "../../widgets.js";
import { isNarrowed } from "./activity_model.js";
import { CATALOGS, CATALOG_CHOICES, SORTS, appCount } from "./activity_words.js";

const FLAG_CHIPS = [
  ["installed", "Installed here", "Only the apps that are on this machine"],
  ["offered", "For this system", "Leaves out the apps that cannot be installed on this system"],
];
const CATALOG_NAMES = { both: "Both", library: CATALOGS.library.short, user: CATALOGS.user.short };

// The two rows of controls around the bar. `scope` goes above it and says which apps the bar and the list are about: which catalog, the
// two switches, and the search. `order` goes under it, on the list: how many apps are left, the way back to all of them, and the order.
// `filters` and `sort` are the page's own. A control changes them and calls `onChange`.
export function createToolbar({ filters, sort, onChange }) {
  const catalogPick = segmented(CATALOG_CHOICES.map((id) => [id, CATALOG_NAMES[id]]), (id) => {
    filters.catalog = id;
    onChange();
  });
  catalogPick.element.title = "The catalog that comes with StackOps, your own, or both. An app that is in both is listed as yours.";
  const sortPick = segmented(SORTS, (by) => {
    sort.by = by;
    onChange();
  });
  sortPick.element.title = "By the date of the last commit. Oldest first puts the projects that have been quiet longest at the top.";
  const search = searchInput({
    placeholder: "Find by name, project or description",
    oninput: (value) => {
      filters.term = value;
      onChange();
    },
  });
  const flagChips = FLAG_CHIPS.map(([flag, label, title]) => {
    const count = h("b");
    const toggle = () => {
      if (!filters.flags.delete(flag)) filters.flags.add(flag);
      onChange();
    };
    return { flag, count, element: h("button", { class: "chip-button", type: "button", title, "aria-pressed": "false", onclick: toggle }, h("span", { text: label }), count) };
  });
  const found = h("span", { class: "count" });
  const clear = h("button", { class: "link", type: "button", text: "Clear filters", onclick: () => reset() });
  const scope = h("div", { class: "apps-activity-scope" }, catalogPick.element, h("div", { class: "chip-row" }, flagChips.map((chip) => chip.element)), h("span", { class: "spacer" }), search.element);
  const order = h("div", { class: "apps-activity-order" }, found, clear, h("span", { class: "spacer" }), sortPick.element);

  function reset() {
    filters.term = search.input.value = "";
    filters.flags.clear();
    filters.bands.clear();
    onChange();
  }

  function paint({ catalogCounts, flagCounts, shown }) {
    catalogPick.set(filters.catalog);
    catalogPick.label(CATALOG_CHOICES.map((id) => `${CATALOG_NAMES[id]} · ${catalogCounts[id].toLocaleString()}`));
    sortPick.set(sort.by);
    if (search.input.value !== filters.term) search.input.value = filters.term;
    for (const { flag, count, element } of flagChips) {
      element.setAttribute("aria-pressed", String(filters.flags.has(flag)));
      count.textContent = flagCounts[flag].toLocaleString();
    }
    const all = catalogCounts[filters.catalog];
    found.textContent = shown === all ? appCount(all) : `${shown.toLocaleString()} of ${appCount(all)}`;
    clear.hidden = !isNarrowed(filters);
  }

  return { scope, order, paint, reset };
}
