import { h, icon } from "/assets/scripts/dom.js";
import { countUp } from "../../motion.js";
import { button, glyphTile, pathChip } from "../../widgets.js";
import { plural } from "../../words.js";
import { mark, meter } from "./tools_kit.js";
import { EVERYWHERE, kindOf, placeLabel } from "./words.js";

const SCOPE_WORDS = { user: "In your vault file", workspace: "In this project's vault file" };

// The top of the page: how much the vault holds, as the three things it is made of, and each file's share of it.
// `onLogins`, `onSecrets` and `onNames` are where the three figures lead; `onCheck` opens the check of the vault files.
export function createGlance({ onLogins, onSecrets, onNames, onCheck }) {
  const figure = (title, onclick, lead) => {
    const number = h("strong");
    const word = h("span");
    const hint = h("em");
    const element = h("button", { class: `vault-stats-figure${lead ? " lead" : ""}`, type: "button", title, onclick }, number, word, hint);
    return {
      element,
      set(value, noun, note) {
        countUp(number, value);
        word.textContent = value === 1 ? noun : `${noun}s`;
        hint.textContent = note;
      },
    };
  };
  const logins = figure("See them in the list on the Vault page", onLogins, true);
  const secrets = figure("See when each one is due for replacement", onSecrets, false);
  const values = figure("See the names that are given more than once", onNames, false);
  const scopeLine = h("span", { class: "overline" });
  const files = h("ul", { class: "vault-stats-files" });
  const element = h(
    "section",
    { class: "vault-stats-card vault-stats-glance" },
    h(
      "div",
      { class: "vault-stats-figures" },
      scopeLine,
      h("div", { class: "vault-stats-figure-row" }, logins.element, icon("chevron", 20), secrets.element, icon("chevron", 20), values.element),
      h("p", { class: "dim", text: "A login holds one or more secrets, and a secret holds named values. Only the names are counted: no value is read into this page." }),
    ),
    h("div", { class: "vault-stats-kept" }, h("h3", { class: "overline", text: "Where it is kept" }), files),
  );

  // One file's line: whose it is, its share of the logins, and what it holds. A file that cannot be read says so, with the way to what is wrong.
  function fileRow(file, held, share, scope, several) {
    const tile = glyphTile(kindOf(file.name) === "user" ? "key" : "folder", kindOf(file.name) === "user" ? 252 : 200, 36);
    const name = h("div", { class: "vault-stats-file-name" }, h("strong", { text: placeLabel(file.name) }), pathChip(file.path));
    if (file.problem) {
      return h(
        "li",
        { class: "vault-stats-file broken" },
        mark("bad", 16),
        h("div", { class: "vault-stats-file-name" }, h("strong", { text: placeLabel(file.name) }), h("span", { class: "vault-stats-file-problem", text: `Cannot be read, so nothing in it is counted. ${file.problem}` })),
        button({ label: "See what is wrong", small: true, title: "Opens the check of the vault files, which says what is wrong and where", onclick: onCheck }),
      );
    }
    return h(
      "li",
      { class: `vault-stats-file${scope !== EVERYWHERE && scope !== file.name ? " off" : ""}` },
      tile,
      name,
      several && h("div", { class: "vault-stats-file-share", title: `${Math.round(share * 100)}% of the logins` }, meter(share, "accent")),
      h("span", { class: "vault-stats-file-held num", text: `${plural(held.logins, "login")} · ${plural(held.secrets, "secret")} · ${plural(held.values, "value")}` }),
      button({ label: "Check the file", small: true, tone: "ghost", title: "Whether this file can be used, and what is wrong if not", onclick: onCheck }),
    );
  }

  return {
    element,
    paint({ model, view, scope }) {
      const { totals } = view;
      const readable = model.files.filter((file) => file.exists && !file.problem);
      const inScope = readable.filter((file) => scope === EVERYWHERE || file.name === scope);
      scopeLine.textContent = inScope.length > 1 ? `In all ${inScope.length} vault files` : (SCOPE_WORDS[inScope[0]?.name] ?? `In the vault file of ${inScope[0]?.name.split(":")[1]}`);
      logins.set(totals.logins, "login", inScope.length > 1 ? `in ${inScope.length} files` : "in one file");
      secrets.set(totals.secrets, "secret", `${(totals.secrets / totals.logins).toFixed(1)} a login`);
      values.set(totals.values, "value", `under ${plural(totals.names, "different name")}`);
      const heldBy = (file) => ({
        logins: model.logins.filter((row) => row.source === file.name).length,
        secrets: model.secrets.filter((row) => row.source === file.name).length,
        values: model.secrets.filter((row) => row.source === file.name).reduce((total, row) => total + row.values.length, 0),
      });
      files.replaceChildren(...model.files.filter((file) => file.exists).map((file) => fileRow(file, heldBy(file), heldBy(file).logins / model.logins.length, scope, readable.length > 1)));
    },
  };
}
