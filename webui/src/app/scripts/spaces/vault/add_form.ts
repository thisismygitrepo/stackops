import { type AddWho, createLoginField } from "./add_login";
import { type DomChild, h } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { createDetails } from "./add_details";
import { createPlaces } from "./add_keep";
import { PASTED_SECRET, serviceFor, shapeFor } from "./add_kinds";
import { createStart } from "./add_start";
import { createSummary, indexNames, rowNotes } from "./add_summary";
import { createValues } from "./add_values";
import { createWhen } from "./add_when";

export type AddPlan = ReturnType<ReturnType<typeof createForm>["read"]>;

const DEFAULT_KIND = "api-key";
const block = (title: string, ...content: DomChild[]) => h("section", { class: "vault-add-block" }, h("h3", { text: title }), ...content);

// What Add a secret's window holds: on the left what the secret is, on the right where it is kept and what saving will do, each kept true
// of the other as things are typed. `sources` are the vault files as the server read them. `onTyped` is called when the person puts
// something in, `onPlan` with what a save would do each time that changes, and `onList` with a search word when they ask for the Vault list.
export function createForm({ sources: first, onTyped, onPlan, onList }: { sources: Wire.VaultAddPlace[]; onTyped(): void; onPlan(plan: { who: AddWho }): void; onList(name: string): void }) {
  let sources = first;
  let index = indexNames(sources);
  let placeName = "";
  // The kind the rows follow, or null once they came from pasted lines or from a caller. Until the person settles it, by pressing a kind or
  // pasting lines, it follows the login's name: the kind of a service that is known, and an API key for any other.
  let kind: string | null = DEFAULT_KIND;
  let settled = false;

  const login = createLoginField({ onChange: named, onPlace: setPlace, onList });
  const start = createStart({
    onKind(id) {
      kind = id;
      settled = true;
      shape();
    },
    onLines(pairs) {
      kind = null;
      settled = true;
      start.set(kind);
      details.suggest(PASTED_SECRET);
      values.fill(pairs);
    },
  });
  const values = createValues({ onChange: repaint, onLines: (text) => start.take(text), onTyped });
  const when = createWhen({ onChange: repaint });
  const details = createDetails({ sources, onChange: repaint });
  const places = createPlaces({ onPick: setPlace });
  const summary = createSummary();
  const element = h(
    "div",
    { class: "vault-add-form" },
    block("Which login is it for?", login.element),
    block("What kind of secret is it?", start.element),
    block("Its values", values.element, h("p", { class: "field-hint", text: "A value's name is the variable a terminal or a program finds it under. What you type is covered; the eye on a row shows it." })),
    when.element,
    details.element,
  );
  element.addEventListener("input", (event) => event.isTrusted && onTyped());
  const rail = h("aside", { class: "vault-add-rail" }, h("section", {}, h("h3", { text: "Where it is kept" }), places.element), summary.element);
  const place = () => sources.find((source) => source.name === placeName)!;

  // Everything the form holds: what a save would do, the request that does it, and the first thing in its way as [what to say, the box to go to].
  function read() {
    const who = login.read();
    const held = values.read();
    const dated = when.read();
    const more = details.read(who);
    const rotation = { ...dated.rotation, ...(more.owner && { owner: more.owner }) };
    const secret = { ...more.secret, values: held.rows, ...(Object.keys(rotation).length > 0 && { rotation }) };
    const body = { source: placeName, version: place().version, how: who.how, login: { name: who.name, ...more.login, secrets: [secret] } };
    return { place: place(), who, rows: values.look(), secret, due: dated.due, body, problem: (who.name === "" ? ["Say which login it is for.", login.input] as const : null) ?? held.problem ?? more.problem ?? dated.problem };
  }

  function repaint() {
    details.show(login.read(), placeName);
    const plan = read();
    values.remark(rowNotes({ rows: plan.rows, index, place: plan.place, who: plan.who }));
    summary.show(plan);
    onPlan(plan);
  }

  // The rows follow the kind, and take the names a known service's programs look for, until lines are pasted or the person names them.
  function shape() {
    const made = shapeFor(kind!, login.read().name);
    start.set(kind);
    details.suggest(made.secret);
    values.shape(made.names);
  }

  function named() {
    if (!settled) kind = serviceFor(login.read().name)?.kind ?? DEFAULT_KIND;
    if (kind) shape();
    repaint();
  }

  function setPlace(name: string) {
    placeName = name;
    places.show(sources, placeName);
    login.show(sources, placeName);
    repaint();
  }

  return {
    element,
    rail,
    read,
    where: () => placeName,
    // The vault files as they were read, again after a save found them changed, and the one the secret goes to.
    show(given: Wire.VaultAddPlace[], name: string) {
      sources = given;
      index = indexNames(sources);
      setPlace(name);
    },
    // Goes to the box something is wrong with, opening More details when it is in there.
    attend(box: HTMLElement) {
      if (details.holds(box)) details.reveal(box);
      else box?.focus();
    },
    // What a caller asked the view to start with, by the commands' parameter names.
    begin({ replace, secretName, keys, name }: { replace: boolean; secretName: string; keys: string[]; name: string }) {
      if (replace) login.choose("replace");
      if (secretName) details.name(secretName);
      if (keys.length > 0) {
        kind = null;
        settled = true;
      }
      login.set(name);
      if (keys.length > 0) {
        start.set(kind);
        values.shape(keys);
      }
      if (name) values.focus();
      else login.arrive();
    },
  };
}
