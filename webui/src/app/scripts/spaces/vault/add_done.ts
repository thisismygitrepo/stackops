import type { AddPlan } from "./add_form";
import type * as Wire from "../../../../api/contracts";
import { h } from "../../../../scripts/dom";
import { button, pathChip } from "../../widgets";
import { plural } from "../../words";
import { listed } from "./add_login";
import { longDate } from "./add_when";
import { mark } from "./tools_kit";
import { kindOf, placeLabel } from "./words";

// What a save wrote, in words, and what a person would want next: to see it in the list, to load it into a terminal, or to add another.
// `plan` is what the view said it would do, `saved` is what the server says it did. No value is shown: only the names of the values.
export function doneView({ plan, saved, onList, onLoad, onAgain, onClose }: { plan: AddPlan; saved: Wire.VaultAdded; onList(): void; onLoad(): void; onAgain(): void; onClose(): void }) {
  const { who, secret, place, due } = plan;
  const names = secret.values.map((row) => row.key);
  const where = kindOf(place.name) === "user" ? "your vault" : `the vault of ${placeLabel(place.name).toLowerCase()}`;
  const title = who.how === "join" ? `Added a secret to ${who.name}` : who.how === "replace" ? `Replaced ${who.name}` : `Added ${who.name} to ${where}`;
  const login = who.how === "join" ? ` ${who.name} now has ${plural(saved.secrets, "secret")}.` : "";
  const file = saved.created
    ? "The vault file was not there, so it was created with this login in it, for you alone to read, with its schema beside it."
    : `The file now holds ${plural(saved.logins, "login")}${who.how === "replace" ? "" : ", and the others are as they were"}.`;
  return {
    body: h(
      "div",
      { class: "vault-add-done" },
      mark("good", 28),
      h("h2", { text: title }),
      h("p", { text: `Its secret ${secret.name} holds ${plural(names.length, "value")}: ${listed(names)}.${login}` }),
      h("p", { text: file }),
      pathChip(saved.path),
      due && h("p", { class: "dim", text: `It is marked as due for replacement on ${longDate(due)}.` }),
      h(
        "div",
        { class: "vault-add-next" },
        h("div", {}, h("strong", { text: "To use it" }), h("span", { text: `Load it into a terminal, and programs started there find ${names.length === 1 ? "it" : "them"} under ${listed(names)}.` })),
        button({ label: "Load it into a terminal", glyph: "terminal", small: true, onclick: onLoad }),
      ),
    ),
    foot: [
      h("span", { class: "spacer" }),
      button({ label: "Add another", glyph: "plus", onclick: onAgain }),
      button({ label: "Done", onclick: onClose }),
      button({ label: "See it in the Vault list", glyph: "arrow", tone: "primary", onclick: onList }),
    ],
  };
}
