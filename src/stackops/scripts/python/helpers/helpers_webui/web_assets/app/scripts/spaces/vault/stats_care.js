import { h } from "/assets/scripts/dom.js";
import { button } from "../../widgets.js";
import { plural } from "../../words.js";
import { openWhich } from "./stats_which.js";
import { NOTES } from "./stats_words.js";
import { mark, meter } from "./tools_kit.js";

const verb = (count, one, many) => (count === 1 ? one : many);
// One line per secret, with the names it is listed for gathered into its note.
const bySecret = (values) => [...Map.groupBy(values, (value) => value.row).entries()].map(([row, held]) => ({ ...row, names: held.map((value) => value.name).join(", ") }));

// The entries that are empty or odd: nothing here stops the vault from working, and each is worth a look. `onRecords` goes to the secrets
// whose rotation record is incomplete, which the section above this one lists.
export function createOdd({ onRecords }) {
  const body = h("ul", { class: "vault-stats-odd" });
  const element = h("section", { class: "vault-stats-card" }, h("header", { class: "vault-stats-card-head" }, h("h3", { text: "Worth a look" }), h("p", { text: "Entries that are empty or odd. None of them stops the vault from working." })), body);

  function line(tone, title, detail, label, action) {
    const opener = button({ label, small: true, onclick: () => action(opener) });
    return h("li", { class: "vault-stats-odd-row" }, mark(tone), h("div", {}, h("strong", { text: title }), h("p", { text: detail })), opener);
  }

  return {
    element,
    paint(view) {
      const { unloadable, blank, hollow, twins } = view.odd;
      const partial = view.standings.partial;
      const which = (title, lede, rows, note) => (anchor) => openWhich(anchor, { title, lede, rows, note });
      const lines = [
        unloadable.length > 0 && line(
          "warn", `${plural(unloadable.length, "value name")} cannot be loaded into a terminal`,
          "A name loads as a variable, so it must be letters, digits and underscores, and must not start with a digit. A secret that holds such a name is refused when it is loaded.", "See which",
          which("Names that cannot be loaded", "Rename each in its login's form, and its secret loads again.", bySecret(unloadable), (row) => row.names),
        ),
        hollow.length > 0 && line(
          "note", `${plural(hollow.length, "secret")} ${verb(hollow.length, "holds", "hold")} no value`, "There is nothing in it to load or to replace.", "See which",
          which("Secrets with no value", "Add a value in the login's form, or remove the secret.", hollow),
        ),
        blank.length > 0 && line(
          "note", `${plural(blank.length, "value")} ${verb(blank.length, "is", "are")} blank`, "A name with nothing written in it: a placeholder that was never filled in, or a value that is meant to be empty.", "See which",
          which("Blank values", "The names below have nothing written in them.", bySecret(blank), (row) => row.names),
        ),
        twins.length > 0 && line(
          "note", `${plural(twins.reduce((total, same) => total + same.length, 0), "login")} share a name and an account`, "A tool that picks a login by its name cannot tell them apart.", "See which",
          which("Logins that share a name and an account", "Give each a different account name in its form. Each is listed with its secrets.", twins.flat(), (row) => row.holds),
        ),
        partial > 0 && line(
          "note", `${plural(partial, "rotation record")} ${verb(partial, "is", "are")} incomplete`, "A date or an interval is missing or cannot be used, so the page cannot tell when the secret is due.", verb(partial, "See it", "See them"),
          onRecords,
        ),
      ].filter(Boolean);
      body.replaceChildren(...(lines.length > 0 ? lines : [h("li", { class: "vault-stats-clear" }, mark("good"), h("span", { text: "Nothing odd found. Every secret holds a value, every value has something written in it, and every name can be loaded into a terminal." }))]));
    },
  };
}

// How many logins and secrets carry each optional note. A press on a line shows the ones that go without it.
export function createNotes() {
  const body = h("div", { class: "vault-stats-notes" });
  const element = h(
    "section",
    { class: "vault-stats-card" },
    h("header", { class: "vault-stats-card-head" }, h("h3", { text: "How well it is described" }), h("p", { text: "The notes a login or secret can carry, which make it easier to find and to tell apart. Press a line to see what goes without." })),
    body,
  );
  return {
    element,
    paint(view) {
      body.replaceChildren(
        ...NOTES.map(([note, of, words, without]) => {
          const whole = view.totals[of];
          const lacking = view.lacking[note];
          const kind = of === "logins" ? "Logins" : "Secrets";
          const row = h(
            "button",
            {
              class: "vault-stats-bar wide", type: "button", disabled: lacking.length === 0, title: lacking.length === 0 ? "Every one of them does" : `See the ${lacking.length} that ${without}`,
              onclick: () => openWhich(row, { title: `${kind} that ${without}`, lede: `${lacking.length} of ${whole}. The note is added in the login's form.`, rows: lacking }),
            },
            h("span", { text: `${kind} that ${words}` }),
            meter(whole ? (whole - lacking.length) / whole : 0, "accent"),
            h("b", { class: "num", text: `${whole - lacking.length} of ${whole}` }),
          );
          return row;
        }),
      );
    },
  };
}
