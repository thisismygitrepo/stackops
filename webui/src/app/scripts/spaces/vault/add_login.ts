import type * as Wire from "../../../../api/contracts";
import { h } from "../../../../scripts/dom";
import { createCombo } from "../../combo";
import { avatar, button, glyphTile, segmented } from "../../widgets";
import { plural } from "../../words";
import { serviceFor, servicesLike } from "./add_kinds";
import { mark } from "./tools_kit";
import { placeLabel, valueCount } from "./words";

type How = "new" | "replace" | "join";
export type AddWho = { name: string; twins: number } & (
  | { how: "new"; match: null }
  | { how: "replace" | "join"; match: Wire.VaultListedLogin }
);

const HOWS: [How, string][] = [["join", "Add to it"], ["replace", "Replace it"], ["new", "Keep both"]];
export const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));
const secretNames = (login: Wire.VaultListedLogin) => listed(login.secrets.map((secret) => secret.name));

// Which login the secret is for: a name to type, or one to pick from the logins the chosen vault file holds and from the services whose
// value names are known. Under it the view says how that name stands in the file, and where a login of that name is already there it asks
// what to do about it: add the secret to it, replace it, or keep both.
// `onChange` is called when the name or that choice changes, `onPlace` with the vault file the person asks to switch to, and `onList` with a
// search word when they ask to see logins in the Vault list.
export function createLoginField({ onChange, onPlace, onList }: { onChange(): void; onPlace(name: string): void; onList(name: string): void }) {
  let sources: Wire.VaultAddPlace[] = [];
  let place: Wire.VaultAddPlace | undefined;
  let wanted: How = "join";
  const typed = () => combo.input.value.trim();
  const twins = () => (place ? place.logins.filter((login) => login.name === typed()) : []);

  // A design choice: the box has the focus on arrival and its list stays shut, so the whole form is in view. The list opens on a click, an
  // arrow key or the first letter. The answer that is held back here is one the box stops waiting for as soon as it asks again.
  let hushed = false;

  function suggest(term: string) {
    if (hushed) {
      hushed = false;
      return new Promise<never>(() => {});
    }
    const word = term.trim().toLowerCase();
    const held = new Map<string, Wire.VaultListedLogin[]>();
    for (const login of place?.logins ?? []) if (login.name.toLowerCase().includes(word)) held.set(login.name, [...(held.get(login.name) ?? []), login]);
    const mine = [...held].map(([name, logins]) => ({
      value: name, lead: avatar(name, 30),
      hint: `Already in ${placeLabel(place!.name)} · ${logins.length > 1 ? `${logins.length} logins of this name` : `${plural(logins[0].secrets.length, "secret")}: ${secretNames(logins[0])}`}`,
    }));
    const known = servicesLike(word).filter((service) => !held.has(service.name)).map((service) => ({
      value: service.name, label: service.label, lead: glyphTile(service.own ? "bolt" : "sparkle", service.own ? 165 : 252, 30),
      hint: service.own ?? `Its programs look for ${listed(service.names)}`,
    }));
    // What is typed stays the first choice, so Enter or Tab keeps a name that only starts like a suggestion.
    const exact = term.trim() === "" || held.has(term.trim()) || known.some((option) => option.value === term.trim());
    return [...(exact ? [] : [{ value: term.trim(), lead: mark("idle", 14), hint: "A new login with this name" }]), ...mine, ...known];
  }

  const combo = createCombo({ placeholder: "Such as github, openai or aws-production", glyph: "key", label: "The login this secret is for", suggest, onInput: changed, onPick: changed });
  const picker = segmented(HOWS, (value) => {
    wanted = value;
    changed();
  });
  // The parts of the line under the box stay where they are and only change what they say: a choice pressed with the keyboard keeps the focus.
  const sign = h("span", { class: "vault-add-sign" });
  const said = h("p");
  const effect = h("span");
  const choice = h("div", { class: "vault-add-choice", hidden: true }, picker.element, effect);
  const offers = h("div", { class: "vault-add-choice", hidden: true });
  const standing = h("div", { class: "vault-add-standing", role: "status" }, sign, h("div", {}, said, choice, offers));

  function changed() {
    paint();
    onChange();
  }

  function line(tone: string, text: string, { how = null, consequence = "", offer = null, aside = "" }: {
    how?: How | null; consequence?: string; offer?: [string, () => void] | null; aside?: string;
  } = {}) {
    sign.replaceChildren(mark(tone));
    said.textContent = text;
    choice.hidden = how === null;
    if (how !== null) picker.set(how);
    effect.className = how === "replace" ? "vault-add-loss" : "dim";
    effect.textContent = consequence;
    offers.hidden = offer === null;
    offers.replaceChildren(...(offer ? [button({ label: offer[0], small: true, onclick: offer[1] }), aside && h("span", { class: "dim", text: aside })].filter(Boolean) : []));
  }

  function paint() {
    const name = typed();
    if (!place) return;
    if (name === "") return line("idle", "The service or account it belongs to. Pick a login you already have to add this secret to it.");
    const found = twins();
    const service = serviceFor(name);
    const near = place.logins.find((login) => login.name !== name && login.name.toLowerCase() === name.toLowerCase());
    const elsewhere = sources.find((source) => source !== place && !source.problem && source.logins.some((login) => login.name === name));
    if (found.length === 1) {
      const login = found[0];
      const holds = `${plural(login.secrets.length, "secret")} (${secretNames(login)})`;
      const consequence =
        wanted === "join" ? `This becomes one more secret of ${name}. Its ${holds} ${login.secrets.length === 1 ? "stays as it is" : "stay as they are"}.`
        : wanted === "replace" ? `${name} is replaced by what you enter here. Its ${holds} and ${plural(valueCount(login), "value")} are removed, and cannot be brought back.`
        : `A second login called ${name} is added beside the first. Give it an account under More details, so the two can be told apart.`;
      return line(wanted === "replace" ? "warn" : "note", `${[name, login.accountName].filter(Boolean).join(" · ")} is already in ${placeLabel(place!.name)}, with ${holds}.`, { how: wanted, consequence });
    }
    if (found.length > 1) {
      const accounts = found.map((login) => login.accountName).filter((account) => account !== undefined);
      return line("note", `${placeLabel(place!.name)} already has ${found.length} logins called ${name}${accounts.length > 0 ? `: ${listed(accounts)}` : ""}. This adds one more.`, {
        offer: ["See them in the Vault list", () => onList(name)], aside: "Give it an account under More details, to tell it apart. To change one of the others, open it from the list.",
      });
    }
    // What StackOps reads itself it reads from the person's own vault file, never from a project's.
    const yours = sources.find((source) => source.name === "user" && !source.problem);
    if (service?.own && place.name !== "user") return line("warn", `${service.own} It only looks for it in Yours, so here it would not be found.`, yours ? { offer: ["Keep it in Yours instead", () => onPlace("user")] } : {});
    if (near) return line("note", `There is a login called ${near.name} here, written with other capitals. A name has to match exactly to add to it.`, { offer: [`Use ${near.name}`, () => set(near.name)] });
    if (elsewhere) return line("note", `A new login in ${placeLabel(place!.name)}. ${placeLabel(elsewhere.name)} also has a login called ${name}.`, { offer: [`Keep it in ${placeLabel(elsewhere.name)} instead`, () => onPlace(elsewhere.name)] });
    if (service?.own) return line("note", `A new login. ${service.own} StackOps looks for it under exactly this name${service.account ? ", and tells its keys apart by their account: give it one under More details" : ""}.`);
    line("good", `A new login called ${name}.`);
  }

  function set(name: string) {
    combo.setValue(name);
    changed();
  }

  return {
    element: h("div", { class: "vault-add-who" }, combo.element, standing),
    input: combo.input,
    set,
    arrive() {
      hushed = true;
      combo.input.focus();
      hushed = false;
    },
    // What to do when one login of the name is there: only asked for by a caller that opens the view to replace.
    choose(how: How) {
      wanted = how;
      paint();
    },
    // The vault files as they were read, and the one the secret goes to.
    show(given: Wire.VaultAddPlace[], placeName: string) {
      sources = given;
      place = given.find((source) => source.name === placeName);
      paint();
    },
    // The name, what saving does about it, the one login it joins or replaces, and how many logins of that name the file holds.
    read(): AddWho {
      const found = twins();
      const how = found.length === 1 ? wanted : "new";
      const choice = { name: typed(), twins: found.length };
      return how === "new" ? { ...choice, how, match: null } : { ...choice, how, match: found[0] };
    },
  };
}
