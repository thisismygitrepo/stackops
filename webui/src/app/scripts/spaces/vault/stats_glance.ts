import { type Stats, type StatsFile, type shape } from "./stats_model";
import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { countUp } from "../../motion";
import { button, glyphTile, pathChip } from "../../widgets";
import { plural } from "../../words";
import { meter } from "./tools_kit";
import { EVERYWHERE, kindOf, placeLabel } from "./words";

const SCOPE_WORDS: Record<string, string> = { user: "in your vault file", workspace: "in this project's vault file" };

// The top of the page: how much the vault holds, as the three things it is made of, and each file's share of it.
// `onLogins`, `onSecrets` and `onNames` are where the three figures lead; `onCheck` opens the check of the vault files.
export function createGlance({ onLogins, onSecrets, onNames, onCheck }: { onLogins(): void; onSecrets(): void; onNames(): void; onCheck(): void }) {
  const figure = (title: string, onclick: () => void, lead: boolean) => {
    const number = h("strong");
    const word = h("span");
    const hint = h("em");
    const element = h("button", { class: `vault-stats-figure${lead ? " lead" : ""}`, type: "button", title, onclick }, number, word, hint);
    return {
      element,
      set(value: number, noun: string, note: string) {
        countUp(number, value);
        word.textContent = value === 1 ? noun : `${noun}s`;
        hint.textContent = note;
      },
    };
  };
  const logins = figure("See them in the list on the Vault page", onLogins, true);
  const secrets = figure("See when each one is due for replacement", onSecrets, false);
  const values = figure("See the names that are given more than once", onNames, false);
  const files = h("ul", { class: "vault-stats-files" });
  const element = h(
    "section",
    { class: "vault-stats-card vault-stats-glance" },
    h(
      "div",
      { class: "vault-stats-figures" },
      h("div", { class: "vault-stats-figure-row" }, logins.element, icon("chevron", 20), secrets.element, icon("chevron", 20), values.element),
      h("p", { class: "dim", text: "A login holds one or more secrets, and a secret holds named values. Only the names are counted: no value is read into this page." }),
    ),
    h("div", { class: "vault-stats-kept" }, h("h3", { class: "overline", text: "Where it is kept" }), files),
  );

  // One file's line: whose it is, its share of the logins, and what it holds. With a file chosen above, the others step back.
  function fileRow(file: StatsFile, held: Wire.VaultCounts, share: number, scope: string, several: boolean) {
    return h(
      "li",
      { class: `vault-stats-file${scope !== EVERYWHERE && scope !== file.name ? " off" : ""}` },
      glyphTile(kindOf(file.name) === "user" ? "key" : "folder", kindOf(file.name) === "user" ? 252 : 200, 36),
      h(
        "div",
        { class: "vault-stats-file-text" },
        h("div", { class: "vault-stats-file-name" }, h("strong", { text: placeLabel(file.name) }), pathChip(file.path)),
        h("div", { class: "vault-stats-file-line", title: several ? `${Math.round(share * 100)}% of the logins` : undefined }, several && meter(share, "accent"), h("span", { class: "num", text: `${plural(held.logins, "login")} · ${plural(held.secrets, "secret")} · ${plural(held.values, "value")}` })),
      ),
      button({ label: "Check the file", small: true, tone: "ghost", title: "Whether this file can be used, and what is wrong if not", onclick: onCheck }),
    );
  }

  return {
    element,
    paint({ model, view, scope }: { model: ReturnType<typeof shape>; view: Stats; scope: string }) {
      const { totals } = view;
      const readable = model.files.filter((file) => file.exists && !file.problem);
      const inScope = readable.filter((file) => scope === EVERYWHERE || file.name === scope);
      logins.set(totals.logins, "login", inScope.length > 1 ? `in ${inScope.length} vault files` : (SCOPE_WORDS[inScope[0].name] ?? `in the vault file of ${inScope[0].name.split(":")[1]}`));
      secrets.set(totals.secrets, "secret", `${Number((totals.secrets / totals.logins).toFixed(1))} a login`);
      values.set(totals.values, "value", `under ${plural(totals.names, "different name")}`);
      const heldBy = (file: StatsFile) => ({
        logins: model.logins.filter((row) => row.source === file.name).length,
        secrets: model.secrets.filter((row) => row.source === file.name).length,
        values: model.secrets.filter((row) => row.source === file.name).reduce((total, row) => total + row.values.length, 0),
      });
      files.replaceChildren(...readable.map((file) => {
        const held = heldBy(file);
        return fileRow(file, held, held.logins / model.logins.length, scope, readable.length > 1);
      }));
    },
  };
}
