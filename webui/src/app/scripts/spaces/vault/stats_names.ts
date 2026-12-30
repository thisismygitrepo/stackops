import type { Stats, StatsLogin } from "./stats_model";
import { h } from "../../../../scripts/dom";
import { button, pill } from "../../widgets";
import { plural } from "../../words";
import { openWhich } from "./stats_which";
import { mark, meter } from "./tools_kit";

const NAMES_AT_FIRST = 6;
const LOGINS_SHOWN = 6;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// The value names more than one secret gives a value to. A name is one variable in a terminal, so two secrets that give it different values
// cannot be loaded together; the ones that would stop a load come first. Which secrets share a value is told by a letter, never by the value.
export function createRepeated() {
  const body = h("div", { class: "vault-stats-names" });
  const element = h(
    "section",
    { class: "vault-stats-card" },
    h(
      "header",
      { class: "vault-stats-card-head" },
      h("h3", { text: "Value names given more than once" }),
      h("p", { text: "A value's name becomes one variable in a terminal. Loading the secrets one at a time is fine. Loading several at once stops when two of them give one name different values." }),
    ),
    body,
  );
  let repeated: Stats["repeated"] = [];
  let all = false;

  function line(item: Stats["repeated"][number]) {
    // The letters follow the order the secrets are listed in, so the first one is always A.
    const letters = new Map<number, string>();
    for (const value of item.given) if (!letters.has(value.variant)) letters.set(value.variant, LETTERS[letters.size] ?? String(letters.size + 1));
    const row = h(
      "button",
      {
        class: "vault-stats-name", type: "button", title: "See the secrets that give it a value",
        onclick: () =>
          openWhich(row, {
            title: item.name,
            lede: item.variants > 1 ? `${plural(item.given.length, "secret")} give it ${item.variants} different values. The same letter means the same value.` : `${plural(item.given.length, "secret")} give it the same value, so loading them together works.`,
            rows: item.given.map((value) => ({ ...value.row, letter: letters.get(value.variant)! })).sort((left, right) => left.letter.localeCompare(right.letter)),
            note: (shown) => (item.variants > 1 ? `Value ${shown.letter}` : ""),
          }),
      },
      h("code", { text: item.name }),
      h("span", { class: "dim num", text: `in ${plural(item.given.length, "secret")}` }),
      item.variants > 1 ? pill(`${item.variants} different values`, "warn") : pill("The same value"),
    );
    return row;
  }

  function paint() {
    if (repeated.length === 0) {
      body.replaceChildren(h("p", { class: "vault-stats-clear" }, mark("good"), h("span", { text: "Every value name is given by one secret only, so any of them can be loaded together." })));
      return;
    }
    body.replaceChildren(
      ...(all ? repeated : repeated.slice(0, NAMES_AT_FIRST)).map(line),
      repeated.length > NAMES_AT_FIRST && !all
        ? button({
            label: `Show all ${repeated.length}`, small: true, tone: "ghost",
            onclick: () => {
              all = true;
              paint();
            },
          })
        : "",
    );
  }

  return {
    element,
    paint(view: Stats) {
      repeated = view.repeated;
      paint();
    },
  };
}

// The logins that hold the most, by how many values they hold. `onShow` goes to a login in the list on the Vault page.
export function createLargest({ onShow }: { onShow(row: StatsLogin): void }) {
  const body = h("div", { class: "vault-stats-largest" });
  const element = h("section", { class: "vault-stats-card" }, h("header", { class: "vault-stats-card-head" }, h("h3", { text: "Largest logins" }), h("p", { text: "The logins that hold the most values. Press one to open it in the list." })), body);
  return {
    element,
    paint(view: Stats) {
      const top = view.largest[0]?.values || 1;
      body.replaceChildren(
        ...view.largest.slice(0, LOGINS_SHOWN).map((row) =>
          h(
            "button",
            { class: "vault-stats-bar wide", type: "button", title: "Show this login in the list on the Vault page", onclick: () => onShow(row) },
            h("span", {}, row.login, row.account && h("span", { class: "dim", text: ` · ${row.account}` })),
            meter(row.values / top, "accent"),
            h("b", { class: "num", text: `${plural(row.secrets, "secret")} · ${plural(row.values, "value")}` }),
          ),
        ),
      );
    },
  };
}
