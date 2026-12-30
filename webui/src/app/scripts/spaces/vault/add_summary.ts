import { type AddNotes, NAME_RULE } from "./add_values";
import type { AddPlan } from "./add_form";
import type * as Wire from "../../../../api/contracts";
import { h, tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { plural } from "../../words";
import { loadable } from "./add_kinds";
import { listed } from "./add_login";
import { longDate } from "./add_when";
import { mark } from "./tools_kit";
import { MASK, placeLabel, valueCount } from "./words";

const ORDINALS = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth"];
const ordinal = (count: number) => ORDINALS[count] ?? `${count}th`;

// Where every value name of the vault is defined, to tell when a new value would share its name with one that is already there.
export function indexNames(sources: Wire.VaultAddPlace[]) {
  const index = new Map<string, { source: string; login: Wire.VaultListedLogin; secret: string }[]>();
  for (const source of sources) for (const login of source.logins) for (const secret of login.secrets) for (const row of secret.values) index.set(row.key, [...(index.get(row.key) ?? []), { source: source.name, login, secret: secret.name }]);
  return index;
}

// What the view says under a row about its name: one a terminal cannot hold, one given twice, or one another secret already defines. The
// last is worth knowing and nothing wrong. The secrets of a login that is being replaced do not count: they are on their way out.
export function rowNotes({ rows, index, place, who }: Pick<AddPlan, "rows" | "place" | "who"> & { index: ReturnType<typeof indexNames> }) {
  const notes: AddNotes = new Map();
  const seen = new Set<string>();
  for (const { name, empty, row } of rows) {
    if (name === "") continue;
    const others = (index.get(name) ?? []).filter((spot) => !(who.how === "replace" && spot.source === place.name && spot.login === who.match));
    if (!loadable(name)) notes.set(row, { tone: "bad", text: NAME_RULE });
    else if (seen.has(name)) notes.set(row, { tone: "bad", text: "This name is listed twice." });
    // A name the view suggested says nothing about another secret until a value is kept under it.
    else if (others.length > 0 && !(empty && row.auto)) {
      const [first] = others;
      const where = `${[first.login.name, first.login.accountName].filter(Boolean).join(" · ")} › ${first.secret}${first.source === place.name ? "" : ` in ${placeLabel(first.source)}`}`;
      notes.set(row, { tone: "note", text: `${where}${others.length > 1 ? ` and ${plural(others.length - 1, "other secret")}` : ""} also ${others.length > 1 ? "have" : "has"} a value called ${name}. Loaded into one terminal together, only the last of them is kept.` });
    }
    seen.add(name);
  }
  return notes;
}

// What saving will do, in the order it happens, and the names a terminal gets when the secret is loaded into it. Shown beside the form and
// kept up to date with it, so nothing about a save is a surprise.
export function createSummary() {
  const steps = h("ul", { class: "vault-add-steps" });
  const gets = h("ul", { class: "vault-add-gets" });
  const step = (tone: string, text: string) => h("li", { class: tone }, mark(tone, 13), h("span", { text }));

  function show({ place, who, rows, secret, due }: AddPlan) {
    const filled = rows.filter((row) => !row.empty);
    const waiting = rows.filter((row) => row.empty && row.name !== "");
    const login =
      who.name === "" ? step("idle", "Say which login it is for.")
      : who.how === "join" ? step("good", `${who.name} gets its ${ordinal(who.match.secrets.length + 1)} secret. What it holds stays as it is.`)
      : who.how === "replace" ? step("warn", `${who.name} is replaced. Its ${plural(who.match.secrets.length, "secret")} and ${plural(valueCount(who.match), "value")} are removed.`)
      : who.twins > 0 ? step("note", `One more login called ${who.name}. The file then holds ${who.twins + 1} of that name.`)
      : step("good", `A new login, ${who.name}.`);
    steps.replaceChildren(
      ...[
        !place.exists && step("note", `${placeLabel(place.name) === "Yours" ? "Your vault file" : `The vault file of ${placeLabel(place.name).toLowerCase()}`} is created first, at ${tildify(place.path, state.boot.home)}, for you alone to read. Its schema is put beside it.`),
        login,
        filled.length > 0 ? step("good", `Its secret ${secret.name || "(not named yet)"} holds ${plural(filled.length, "value")}.`) : step("idle", "Type or paste the value to keep."),
        waiting.length > 0 && filled.length > 0 && step("idle", `${listed(waiting.map((row) => row.name))} ${waiting.length === 1 ? "is" : "are"} left out: nothing was typed for ${waiting.length === 1 ? "it" : "them"}.`),
        due && step("good", `It is marked as due for replacement on ${longDate(due)}.`),
        place.exists && step("good", who.how === "new" ? "Every login the file holds stays as it is." : "Every other login in the file stays as it is."),
      ].filter((node) => !!node),
    );
    gets.replaceChildren(
      ...(filled.length > 0
        ? filled.map((row) => h("li", { class: row.name !== "" && loadable(row.name) ? "" : "bad" }, h("code", { text: row.name || "No name yet" }), h("span", { text: MASK })))
        : [h("li", { class: "blank" }, h("span", { text: "The names of its values, once there are some." }))]),
    );
  }

  return {
    element: h(
      "div",
      { class: "vault-add-summary" },
      h("section", {}, h("h3", { text: "What saving does" }), steps),
      h("section", {}, h("h3", { text: "What a terminal gets" }), gets, h("p", { class: "vault-add-gets-note", text: "These become variables in a terminal, or for one program, when the secret is loaded into it." })),
    ),
    show,
  };
}
