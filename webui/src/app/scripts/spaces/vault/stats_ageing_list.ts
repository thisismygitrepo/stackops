import type { StatsSecret } from "./stats_model";
import { h } from "../../../../scripts/dom";
import { button, pill } from "../../widgets";
import { plural } from "../../words";
import { rotationWords } from "./stats_words";
import { placeLabel } from "./words";

type Shown = { rows: StatsSecret[]; heading: string; narrowed: boolean; several: boolean };

const SHOWN_AT_FIRST = 8;
const share = (part: number, whole: number) => `${Math.max(0, Math.min(1, part / whole)) * 100}%`;

// How much of its interval a secret has used. One that is overdue shows its whole wait instead: the interval, then the time past it, to
// scale, so a day late and a year late do not look alike.
function gauge(row: StatsSecret) {
  const { age, every } = row.rotation!;
  if (row.standing === "due") {
    return h(
      "span",
      { class: "vault-stats-gauge", role: "img", "aria-label": `${plural(every, "day")} of interval, then ${plural(age - every, "day")} past it`, title: `Its ${plural(every, "day")} of interval, then ${plural(age - every, "day")} past it` },
      h("i", { class: "spent", style: `width:${share(every, age)}` }),
      h("i", { class: "bad", style: `width:${share(age - every, age)}` }),
    );
  }
  const tone = row.standing === "soon" ? "warn" : "calm";
  return h("span", { class: "vault-stats-gauge", role: "img", "aria-label": `${age} of ${plural(every, "day")} used`, title: `${age} of ${plural(every, "day")} used` }, h("i", { class: tone, style: `width:${share(age, every)}` }));
}

// The secrets behind the figures above it, most pressing first: where each stands, what its record says, and the way to replace it.
// `onShow` goes to the login in the list on the Vault page, `onReplace` to the tool that takes the new values, `onClear` undoes a narrowing.
export function createAgeingList({ onShow, onReplace, onClear }: { onShow(row: StatsSecret): void; onReplace(row: StatsSecret): void; onClear(): void }) {
  const title = h("h3");
  const clear = button({ label: "Show every secret", glyph: "close", small: true, tone: "ghost", onclick: onClear });
  const list = h("ul", { class: "vault-stats-rows" });
  const more = h("div", { class: "vault-stats-more" });
  const element = h("div", { class: "vault-stats-list" }, h("div", { class: "vault-stats-list-head" }, title, clear), list, more);
  let shown: Shown = { rows: [], heading: "", narrowed: false, several: false };
  let all = false;

  function line(row: StatsSecret) {
    const words = rotationWords(row);
    const scheduled = ["due", "soon", "fine"].includes(row.standing);
    return h(
      "li",
      { class: "vault-stats-row" },
      h(
        "button",
        { class: "vault-stats-row-name", type: "button", title: "Show this login in the list on the Vault page", onclick: () => onShow(row) },
        h("strong", {}, row.login, row.account && h("span", { class: "dim", text: ` · ${row.account}` })),
        h("span", { text: shown.several ? `${row.secret} · ${placeLabel(row.source)}` : row.secret }),
      ),
      h("div", { class: "vault-stats-row-gauge" }, scheduled && gauge(row), h("span", { class: "dim", text: words.detail })),
      h("span", { class: "vault-stats-row-state" }, pill(words.text, words.tone), row.rotation?.owner && h("span", { class: "dim", title: "Who replaces it", text: row.rotation.owner })),
      button({ label: "Replace", small: true, title: "Opens the tool that takes its new values and records today as the day it was replaced", onclick: () => onReplace(row) }),
    );
  }

  function paint() {
    title.textContent = shown.heading;
    clear.hidden = !shown.narrowed;
    list.replaceChildren(...(all ? shown.rows : shown.rows.slice(0, SHOWN_AT_FIRST)).map(line));
    more.replaceChildren(
      ...(shown.rows.length > SHOWN_AT_FIRST && !all
        ? [
            button({
              label: `Show all ${shown.rows.length}`, small: true, tone: "ghost",
              onclick: () => {
                all = true;
                paint();
              },
            }),
          ]
        : []),
    );
  }

  return {
    element,
    // `heading` says which secrets these are; `narrowed` that they are a part of them, picked above; `several` that they come from more than one file.
    paint(given: Shown) {
      all = all && given.heading === shown.heading;
      shown = given;
      paint();
    },
  };
}
