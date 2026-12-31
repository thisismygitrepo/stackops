import { useRef } from "react";
import { Combo } from "../../combo";
import { Segments } from "../../controls";
import type * as Wire from "../../../../api/contracts";
import { avatar, button, glyphTile } from "../../widgets";
import { plural } from "../../words";
import { serviceFor, servicesLike } from "./add_kinds";
import { mark } from "./tools_kit";
import { placeLabel, valueCount } from "./words";

export type How = "new" | "replace" | "join";
export type AddWho = { name: string; twins: number } & ({ how: "new"; match: null } | { how: "replace" | "join"; match: Wire.VaultListedLogin });

const HOWS: [How, string][] = [
  ["join", "Add to it"],
  ["replace", "Replace it"],
  ["new", "Keep both"],
];
export const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));
const secretNames = (login: Wire.VaultListedLogin) => listed(login.secrets.map(secret => secret.name));

// Which login the secret is for: a name to type, or one to pick from the logins the chosen vault file holds and from the services whose
// value names are known. Under it the view says how that name stands in the file, and where a login of that name is already there it asks
// what to do about it: add the secret to it, replace it, or keep both.
// `onChange` is called when the name or that choice changes, `onPlace` with the vault file the person asks to switch to, and `onList` with a
// search word when they ask to see logins in the Vault list.

export function readWho(value: string, place: Wire.VaultAddPlace, wanted: How): AddWho {
  const name = value.trim();
  const found = place.logins.filter(login => login.name === name);
  const how = found.length === 1 ? wanted : "new";
  const choice = { name, twins: found.length };
  return how === "new" ? { ...choice, how, match: null } : { ...choice, how, match: found[0] };
}

export function LoginField({
  value,
  wanted,
  place,
  sources,
  set,
  choose,
  onPlace,
  onList,
  input,
}: {
  value: string;
  wanted: How;
  place: Wire.VaultAddPlace;
  sources: Wire.VaultAddPlace[];
  set(name: string): void;
  choose(how: How): void;
  onPlace(name: string): void;
  onList(name: string): void;
  input: React.Ref<HTMLInputElement>;
}) {
  // The box takes the cursor on arrival, and a box that takes the cursor opens its list. The first, empty asking is left unanswered, so the
  // form under it is not covered before anything was typed; a click, a letter or an arrow key opens the list as usual.
  const arrived = useRef(false);
  function suggest(term: string): ReturnType<typeof options> | Promise<never> {
    const first = !arrived.current;
    arrived.current = true;
    return first && term === "" ? new Promise<never>(() => {}) : options(term);
  }
  function options(term: string) {
    const word = term.trim().toLowerCase();
    const held = new Map<string, Wire.VaultListedLogin[]>();
    for (const login of place.logins) if (login.name.toLowerCase().includes(word)) held.set(login.name, [...(held.get(login.name) ?? []), login]);
    const mine = [...held].map(([name, logins]) => ({
      value: name,
      lead: avatar(name, 30),
      hint: `Already in ${placeLabel(place.name)} · ${logins.length > 1 ? `${logins.length} logins of this name` : `${plural(logins[0].secrets.length, "secret")}: ${secretNames(logins[0])}`}`,
    }));
    const known = servicesLike(word)
      .filter(service => !held.has(service.name))
      .map(service => ({
        value: service.name,
        label: service.label,
        lead: glyphTile(service.own ? "bolt" : "sparkle", service.own ? 165 : 252, 30),
        hint: service.own ?? `Its programs look for ${listed(service.names)}`,
      }));
    // What is typed stays the first choice, so Enter or Tab keeps a name that only starts like a suggestion.
    const exact = term.trim() === "" || held.has(term.trim()) || known.some(option => option.value === term.trim());
    return [...(exact ? [] : [{ value: term.trim(), lead: mark("idle", 14), hint: "A new login with this name" }]), ...mine, ...known];
  }

  function line(
    tone: string,
    text: string,
    {
      how = null,
      consequence = "",
      offer = null,
      aside = "",
    }: {
      how?: How | null;
      consequence?: string;
      offer?: [string, () => void] | null;
      aside?: string;
    } = {},
  ) {
    return (
      <div className="vault-add-standing" role="status">
        <span className="vault-add-sign">{mark(tone)}</span>
        <div>
          <p>{text}</p>
          {how && (
            <div className="vault-add-choice">
              <Segments options={HOWS} chosen={how} onPick={choose} />
              <span className={how === "replace" ? "vault-add-loss" : "dim"}>{consequence}</span>
            </div>
          )}
          {offer && (
            <div className="vault-add-choice">
              {button({ label: offer[0], small: true, onclick: offer[1] })}
              {aside && <span className="dim">{aside}</span>}
            </div>
          )}
        </div>
      </div>
    );
  }

  function standing() {
    const name = value.trim();
    if (name === "") return line("idle", "The service or account it belongs to. Pick a login you already have to add this secret to it.");
    const found = place.logins.filter(login => login.name === name);
    const service = serviceFor(name);
    const near = place.logins.find(login => login.name !== name && login.name.toLowerCase() === name.toLowerCase());
    const elsewhere = sources.find(source => source !== place && !source.problem && source.logins.some(login => login.name === name));
    if (found.length === 1) {
      const login = found[0];
      const holds = `${plural(login.secrets.length, "secret")} (${secretNames(login)})`;
      const consequence =
        wanted === "join"
          ? `This becomes one more secret of ${name}. Its ${holds} ${login.secrets.length === 1 ? "stays as it is" : "stay as they are"}.`
          : wanted === "replace"
            ? `${name} is replaced by what you enter here. Its ${holds} and ${plural(valueCount(login), "value")} are removed, and cannot be brought back.`
            : `A second login called ${name} is added beside the first. Give it an account under More details, so the two can be told apart.`;
      return line(
        wanted === "replace" ? "warn" : "note",
        `${[name, login.accountName].filter(Boolean).join(" · ")} is already in ${placeLabel(place.name)}, with ${holds}.`,
        { how: wanted, consequence },
      );
    }
    if (found.length > 1) {
      const accounts = found.map(login => login.accountName).filter(account => account !== undefined);
      return line(
        "note",
        `${placeLabel(place.name)} already has ${found.length} logins called ${name}${accounts.length > 0 ? `: ${listed(accounts)}` : ""}. This adds one more.`,
        {
          offer: ["See them in the Vault list", () => onList(name)],
          aside: "Give it an account under More details, to tell it apart. To change one of the others, open it from the list.",
        },
      );
    }
    // What StackOps reads itself it reads from the person's own vault file, never from a project's.
    const yours = sources.find(source => source.name === "user" && !source.problem);
    if (service?.own && place.name !== "user")
      return line(
        "warn",
        `${service.own} It only looks for it in Yours, so here it would not be found.`,
        yours ? { offer: ["Keep it in Yours instead", () => onPlace("user")] } : {},
      );
    if (near)
      return line("note", `There is a login called ${near.name} here, written with other capitals. A name has to match exactly to add to it.`, {
        offer: [`Use ${near.name}`, () => set(near.name)],
      });
    if (elsewhere)
      return line("note", `A new login in ${placeLabel(place.name)}. ${placeLabel(elsewhere.name)} also has a login called ${name}.`, {
        offer: [`Keep it in ${placeLabel(elsewhere.name)} instead`, () => onPlace(elsewhere.name)],
      });
    if (service?.own)
      return line(
        "note",
        `A new login. ${service.own} StackOps looks for it under exactly this name${service.account ? ", and tells its keys apart by their account: give it one under More details" : ""}.`,
      );
    return line("good", `A new login called ${name}.`);
  }

  return (
    <div className="vault-add-who">
      <Combo
        ref={input}
        value={value}
        autoFocus={!value}
        placeholder="Such as github, openai or aws-production"
        glyph="key"
        label="The login this secret is for"
        suggest={suggest}
        onInput={set}
        onPick={option => set(option.value)}
      />
      {standing()}
    </div>
  );
}
