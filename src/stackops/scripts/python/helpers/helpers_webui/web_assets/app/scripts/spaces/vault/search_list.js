import { h } from "/assets/scripts/dom.js";
import { button } from "../../widgets.js";
import { bundleRow } from "./search_row.js";
import { placeLabel } from "./words.js";

const ROWS_AT_A_TIME = 100;
const STEP_KEYS = { ArrowDown: 1, ArrowUp: -1 };

// The results: one line for each secret, under the file it is kept in when they come from more than one. One line is the current one, which
// the arrow keys move from the search box or from the list, and one can be open. `actions` are the page's; `onEscape` gives the keys back to
// the search box.
export function createList({ actions, read, onEscape }) {
  const list = h("ul", { class: "vault-search-list", "aria-label": "Secrets that match" });
  const more = h("div", { class: "vault-search-more-rows" });
  const blank = h("div", { class: "vault-search-blank" });
  const element = h("div", { class: "vault-search-results" }, list, blank, more);
  let rows = [];
  let limit = ROWS_AT_A_TIME;
  let last = null;
  let current = null;
  let open = null;

  const rowOf = (id) => rows.find((row) => row.id === id);

  // Moves the current line without drawing the list again. `focus` also gives it the keys.
  function mark(id, focus) {
    current = id;
    for (const row of rows) {
      row.element.classList.toggle("current", row.id === id);
      row.head.tabIndex = row.id === id ? 0 : -1;
    }
    const row = rowOf(id);
    row?.element.scrollIntoView({ block: "nearest" });
    if (focus) row?.head.focus({ preventScroll: true });
  }

  function step(move, focus) {
    if (rows.length === 0) return;
    const at = rows.findIndex((row) => row.id === current);
    mark(rows[Math.max(0, Math.min(rows.length - 1, at + move))].id, focus);
  }

  function toggle(id) {
    open = open === id ? null : id;
    current = id;
    draw();
    rowOf(id)?.element.scrollIntoView({ block: "nearest" });
  }

  function draw() {
    const { groups, terms, query, files } = last;
    const held = list.contains(document.activeElement);
    const total = groups.reduce((sum, [, bundles]) => sum + bundles.length, 0);
    const ids = groups.flatMap(([, bundles]) => bundles).slice(0, limit).map((bundle) => bundle.id);
    if (!ids.includes(current)) current = ids[0] ?? null;
    if (!ids.includes(open)) open = null;
    rows = [];
    const items = [];
    let room = limit;
    for (const [place, bundles] of groups) {
      if (room <= 0) break;
      if (groups.length > 1) items.push(h("li", { class: "vault-search-group" }, h("span", { text: placeLabel(place) }), h("span", { class: "count", text: bundles.length.toLocaleString() })));
      for (const bundle of bundles.slice(0, room)) {
        const row = bundleRow(bundle, { terms, query, file: files.get(bundle.source), open: bundle.id === open, current: bundle.id === current, read: (key) => read(bundle, key), actions: { ...actions, toggle: () => toggle(bundle.id) } });
        rows.push({ id: bundle.id, ...row });
        items.push(row.element);
      }
      room -= bundles.length;
    }
    list.replaceChildren(...items);
    list.hidden = rows.length === 0;
    if (held) rowOf(current)?.head.focus({ preventScroll: true });
    more.replaceChildren(
      ...(total > limit
        ? [
            button({
              label: `Show ${Math.min(ROWS_AT_A_TIME, total - limit)} more`, small: true, tone: "ghost",
              onclick: () => {
                limit += ROWS_AT_A_TIME;
                draw();
              },
            }),
          ]
        : []),
    );
  }

  list.addEventListener("keydown", (event) => {
    if (!(event.target instanceof Element) || !event.target.matches(".vault-search-head")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      return onEscape();
    }
    const move = STEP_KEYS[event.key];
    if (move === undefined) return;
    event.preventDefault();
    step(move, true);
  });
  // A line under the pointer does not become the current one: the keys keep their own place.
  list.addEventListener("focusin", (event) => {
    const item = event.target instanceof Element && event.target.matches(".vault-search-head") ? event.target.closest(".vault-search-item") : null;
    if (item && item.dataset.id !== current) mark(item.dataset.id, false);
  });

  return {
    element, step,
    // `groups` is [file name, its matches in order] for each file with a match, `query` what was asked for and `terms` its words, to mark
    // in each line. `fresh` says the search itself changed, which starts the
    // list from its top again; `empty` is what to say in place of the list when no secret is on show, and null otherwise.
    show({ groups, terms, query, files, fresh, empty }) {
      last = { groups, terms, query, files };
      if (fresh) {
        limit = ROWS_AT_A_TIME;
        current = null;
      }
      draw();
      blank.replaceChildren(...(empty ? [empty] : []));
    },
    openCurrent: () => current && toggle(current),
    closeOpen() {
      if (!open) return false;
      toggle(open);
      return true;
    },
    cover: () => rows.forEach((row) => row.cover()),
  };
}
