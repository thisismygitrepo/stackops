import type { Stats, StatsRow } from "./stats_model";
import { h } from "../../../../scripts/dom";
import { button } from "../../widgets";
import { plural } from "../../words";
import { openWhich } from "./stats_which";
import { LABEL_KINDS } from "./stats_words";
import { meter } from "./tools_kit";

const SHOWN_AT_FIRST = 6;

// The tags and scopes the vault uses, as a way in: each kind as a ranked list, and a press on a label shows who carries it.
export function createLabels() {
  const columns = h("div", { class: "vault-stats-kinds" });
  const element = h(
    "section",
    { class: "vault-stats-card" },
    h("header", { class: "vault-stats-card-head" }, h("h3", { text: "Tags and scopes" }), h("p", { text: "They are what a search and a load pick secrets by. Press one to see who carries it." })),
    columns,
  );
  const opened = new Set<string>();
  let labels: Stats["labels"];

  function column(kind: typeof LABEL_KINDS[number]) {
    const rows = labels[kind.id];
    const top = rows[0]?.rows.length ?? 1;
    const line = (item: { label: string; rows: StatsRow[] }) => {
      const row = h(
        "button",
        {
          class: "vault-stats-bar", type: "button", title: `See who carries “${item.label}”`,
          onclick: () => openWhich(row, { title: `${kind.title.slice(0, -1)} “${item.label}”`, lede: `Carried by ${plural(item.rows.length, kind.of)}.`, rows: item.rows }),
        },
        h("span", { text: item.label }),
        meter(item.rows.length / top, "accent"),
        h("b", { class: "num", text: String(item.rows.length) }),
      );
      return row;
    };
    return h(
      "div",
      { class: "vault-stats-kind" },
      h("h4", {}, kind.title, rows.length > 0 && h("b", { class: "num", text: String(rows.length) })),
      rows.length === 0 ? h("p", { class: "dim", text: kind.none }) : (opened.has(kind.id) ? rows : rows.slice(0, SHOWN_AT_FIRST)).map(line),
      rows.length > SHOWN_AT_FIRST && !opened.has(kind.id) &&
        button({
          label: `Show all ${rows.length}`, small: true, tone: "ghost",
          onclick: () => {
            opened.add(kind.id);
            paint();
          },
        }),
    );
  }

  function paint() {
    columns.replaceChildren(...LABEL_KINDS.map(column));
  }

  return {
    element,
    paint(view: Stats) {
      labels = view.labels;
      paint();
    },
  };
}
