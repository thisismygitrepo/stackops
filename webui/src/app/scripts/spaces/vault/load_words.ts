import type * as Wire from "../../../../api/contracts";
import { splitArguments } from "../../../../scripts/dom";
import { request, state } from "../../../../scripts/state";
import { plural } from "../../words";
import { placeLabel } from "./words";

export type LoadSecret = ReturnType<typeof secretsOf>[number];
export type LoadRow = ReturnType<typeof variablesOf>[number];
export type LoadStart = "shell" | "program";
export type Clash = { names: string[]; secrets: LoadSecret[]; variables: LoadRow[] };

export const PATH = "devops vault load";
// The name the command gives a vault file of the person's own choosing.
export const CUSTOM = "custom-file";
const API = "/api/vault/load";

// The server reads the vault with the command's own code and answers in labels. A value only ever comes back from `readValue`.
const ask = <T,>(what: "match" | "value" | "plan", body: object, signal: AbortSignal) =>
  request<T>("POST", `${API}/${what}`, { base: state.settings.workingDirectory, ...body }, signal);
export const readListing = (custom: string, signal: AbortSignal) =>
  request<Wire.LoadListing>("GET", `${API}/list?${new URLSearchParams({ base: state.settings.workingDirectory, custom })}`, undefined, signal);
export const matchHanded = (
  body: {
    custom: string;
    source: string;
    terms: string[];
    login_name: string;
    secret_name: string;
    tags: string[];
    login_tags: string[];
    secret_tags: string[];
    scopes: string[];
    keys: string[];
  },
  signal: AbortSignal,
) => ask<Wire.LoadMatch>("match", body, signal);
export const readValue = (body: Wire.LoadPick & { custom: string; version: string; name: string }, signal: AbortSignal) =>
  ask<Wire.LoadValue>("value", body, signal);
export const planLoad = (
  body: { custom: string; picks: Wire.LoadPick[]; versions: Record<string, string>; start: LoadStart; command: string },
  signal: AbortSignal,
) => ask<Wire.LoadPlan>("plan", body, signal);

export const placeOf = (source: string) => (source === CUSTOM ? "Another file" : placeLabel(source));
export const loginLabel = (secret: LoadSecret) => (secret.account ? `${secret.login} · ${secret.account}` : secret.login);
export const secretLabel = (secret: LoadSecret) => `${loginLabel(secret)} / ${secret.name}`;
export const loginKey = (secret: LoadSecret) => `${secret.source}\n${secret.entry}`;
// The words of a search, split at spaces. Every one of them has to be found, the way the command matches its terms.
export const termsOf = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);
export const matches = (secret: LoadSecret, terms: string[]) => terms.every(term => secret.haystack.some(word => word.includes(term)));

// Every secret of every file, each with the file it is in. `loadable` is false for one the command would refuse: a secret with no values, or
// with a value whose name a terminal cannot take (`unfit`).
export function secretsOf(listing: Wire.LoadListing) {
  return listing.sources.flatMap(source =>
    source.secrets.map(secret => {
      const unfit = secret.values.filter(value => !value.fits).map(value => value.name);
      return {
        ...secret,
        source: source.name,
        path: source.path,
        version: source.version,
        key: `${source.name}\n${secret.entry}\n${secret.secret}`,
        haystack: secret.words.map(word => word.toLowerCase()),
        unfit,
        loadable: secret.values.length > 0 && unfit.length === 0,
      };
    }),
  );
}

// What a terminal would hold once the chosen secrets are loaded, one entry per name, in the order they are defined. `givers` are the chosen
// secrets that carry the name. They clash when their values differ, which the server tells by `group` without sending a value; the command
// loads one value per name and refuses a selection that disagrees. `terminal` says how the name stands in a terminal before the load.
export function variablesOf(chosen: LoadSecret[]) {
  const held = new Map<string, { secret: LoadSecret; value: Wire.LoadValueView }[]>();
  for (const secret of chosen) {
    for (const value of secret.values) {
      const entries = held.get(value.name);
      if (entries) entries.push({ secret, value });
      else held.set(value.name, [{ secret, value }]);
    }
  }
  return [...held].map(([name, givers]) => {
    const groups = new Set(givers.map(giver => giver.value.group));
    return {
      name,
      givers,
      clash: groups.size > 1,
      repeat: groups.size === 1 && givers.length > 1,
      terminal: givers[0].value.terminal,
      json: givers[0].value.json,
    };
  });
}

// The clashes as a person would settle them: one for each set of secrets that disagree, with every name they disagree on.
export function clashesOf(variables: LoadRow[]) {
  const sets = new Map<string, Clash>();
  for (const variable of variables.filter(item => item.clash)) {
    const id = variable.givers.map(giver => giver.secret.key).join("\n\n");
    const set: Clash = sets.get(id) ?? { names: [], secrets: variable.givers.map(giver => giver.secret), variables: [] };
    set.names.push(variable.name);
    set.variables.push(variable);
    sets.set(id, set);
  }
  return [...sets.values()];
}

// The secrets of a clash that cannot stay if `kept` does: the ones that give some name of the clash another value than `kept` gives it.
export function rivalsOf(clash: Clash, kept: LoadSecret) {
  const selected = clash.secrets.indexOf(kept);
  return clash.secrets.filter(
    (other, index) => other !== kept && clash.variables.some(({ givers }) => givers[selected].value.group !== givers[index].value.group),
  );
}

// What the task in the Activity panel is called. Names only: the program's first word and the secrets' labels, never a value.
export function taskTitle(chosen: LoadSecret[], start: LoadStart, program: string) {
  const what = chosen.length === 1 ? secretLabel(chosen[0]) : plural(chosen.length, "secret");
  return start === "shell" ? `Terminal with ${what}` : `${splitArguments(program)[0].split(/[\\/]/).at(-1)} with ${what}`;
}

// A value a caller hands over the way a form holds it, several in one text split as the command's form splits them, or as a list.
export const listOf = (value: unknown) =>
  Array.isArray(value)
    ? value.map(String)
    : typeof value !== "string" || !value
      ? []
      : value.includes("\n")
        ? value.split("\n")
        : splitArguments(value);
