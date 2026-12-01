import { h, shellQuote, splitArguments } from "/assets/scripts/dom.js";
import { kindOf } from "./words.js";

export const PATH = "devops vault search";
export const LOAD_PATH = "devops vault load";
export const ROTATE_PATH = "devops vault rotate";
export const CHECK_PATH = "devops vault validate";
export const SEARCH_HASH = "#/vault/search";

// What is being looked for. `text` is the search box as typed, `place` one vault file's name or nothing for all of them, and the rest are the
// command's exact selectors under its own parameter names. Tags and scopes are picked on the page; the others only arrive from a caller.
export const blankQuery = () => ({ text: "", place: "", tags: [], scopes: [], login_name: "", secret_name: "", login_tags: [], secret_tags: [], keys: [] });
// The selectors that only a caller sets, with what each is called on the page.
export const EXTRAS = [["login_name", "Login is"], ["secret_name", "Secret is"], ["login_tags", "Login tagged"], ["secret_tags", "Secret tagged"], ["keys", "Has the value"]];
const LISTS = ["tags", "scopes", "login_tags", "secret_tags", "keys"];
const SOURCES = { workspace: "workspace", w: "workspace", user: "user", u: "user" };

// The words of the search box, split the way the command's own form splits them: at spaces, with quotes keeping several words as one.
export const termsOf = (text) => splitArguments(text).filter((term) => term.trim());
// Whether anything is asked for that the command can be told: it refuses to select with neither a word nor a selector.
export const isNarrowed = (query) => termsOf(query.text).length > 0 || Boolean(query.login_name || query.secret_name) || LISTS.some((name) => query[name].length > 0);

// A value a caller hands over the way a form holds it (several in one text) or as a list.
const listOf = (value) => (Array.isArray(value) ? value.map(String) : typeof value !== "string" || !value ? [] : value.includes("\n") ? value.split("\n") : splitArguments(value));
const textOf = (values) => values.map(shellQuote).join(" ");

// The query a caller's `preset` asks for. The value to copy becomes a selector for its name, so the secrets that hold it are what is shown.
export function queryOf(preset) {
  return {
    ...blankQuery(),
    text: Array.isArray(preset.terms) ? textOf(preset.terms.map(String)) : typeof preset.terms === "string" ? preset.terms : "",
    place: SOURCES[String(preset.secrets_source ?? "").toLowerCase()] ?? "",
    login_name: typeof preset.login_name === "string" ? preset.login_name : "",
    secret_name: typeof preset.secret_name === "string" ? preset.secret_name : "",
    ...Object.fromEntries(LISTS.map((name) => [name, listOf(preset[name])])),
    keys: [...new Set([...listOf(preset.keys), ...listOf(preset.copy_key)])],
  };
}

// How a command is told to read the one vault file called `place`: by its kind, yours or the project's, where that means one file, and by
// the file's own path in a project whose members keep files of their own, since "the project's" then means all of them.
function sourceOf(place, files) {
  const kin = [...files.values()].filter((file) => file.exists && kindOf(file.name) === kindOf(place));
  return kin.length > 1 ? { custom_path: files.get(place).path } : { secrets_source: kindOf(place) };
}

// The same query by the parameter names `search` and `load` share, as their forms hold values: text, with several joined by spaces.
// `several` says more than one secret matches, which the command has to be told to accept. `files` are the vault files by name.
export function presetOf(query, several, files) {
  const filled = {
    terms: textOf(termsOf(query.text)), ...(query.place ? sourceOf(query.place, files) : { secrets_source: "all" }), login_name: query.login_name, secret_name: query.secret_name,
    ...Object.fromEntries(LISTS.map((name) => [name, textOf(query[name])])),
    all_matches: several ? "on" : "",
  };
  return Object.fromEntries(Object.entries(filled).filter(([, value]) => value));
}

// What picks out one bundle for the tool that loads or replaces it. Two logins can share a name, so where that leaves more than one bundle
// in its file the account goes along as a search word, when it can be one.
export function bundlePreset(bundle, bundles, files) {
  const twins = bundles.filter((other) => other.source === bundle.source && other.login === bundle.login && other.name === bundle.name).length;
  return { ...sourceOf(bundle.source, files), login_name: bundle.login, secret_name: bundle.name, ...(twins > 1 && bundle.account && !/\s/.test(bundle.account) && { terms: bundle.account }) };
}

// The stretches of `text` where a term is found, whatever its case, merged where they touch.
function hitsIn(text, terms) {
  const lower = text.toLowerCase();
  const ranges = [];
  for (const term of terms) {
    const wanted = term.toLowerCase();
    for (let at = lower.indexOf(wanted); wanted && at >= 0; at = lower.indexOf(wanted, at + wanted.length)) ranges.push([at, at + wanted.length]);
  }
  ranges.sort((left, right) => left[0] - right[0]);
  return ranges.reduce((merged, range) => {
    const last = merged.at(-1);
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
    return merged;
  }, []);
}

// `text` with every term marked where it is found: why a secret matched.
export function marked(text, terms) {
  const parts = [];
  let done = 0;
  for (const [from, to] of hitsIn(text, terms)) {
    parts.push(text.slice(done, from), h("mark", { text: text.slice(from, to) }));
    done = to;
  }
  return [...parts, text.slice(done)].filter(Boolean);
}

const found = (text, term) => text.toLowerCase().includes(term.toLowerCase());

// A long note for a line that has room for part of it: cut at its start, so that the first word that was found is in view.
const LEAD_ROOM = 48;
const LEAD_KEPT = 24;
export function excerpt(text, terms) {
  const first = hitsIn(text, terms)[0]?.[0] ?? 0;
  const cut = first > LEAD_ROOM ? text.lastIndexOf(" ", first - LEAD_KEPT) : -1;
  return cut < 0 ? text : `…${text.slice(cut + 1)}`;
}

// What a bundle's own line shows, which is where a match is looked for first.
const lineTexts = (bundle) => [bundle.login, bundle.account, bundle.name, ...bundle.login_tags, ...bundle.tags, ...bundle.scopes, ...bundle.keys.map((key) => key.name)];

// The notes of a bundle that explain a match its own line does not: the first one that carries it, for each term found nowhere on the line.
export function hiddenReasons(bundle, terms) {
  const line = lineTexts(bundle);
  const missing = terms.filter((term) => !line.some((text) => found(text, term)));
  return [...new Set(missing.map((term) => bundle.notes.find((note) => found(note.text, term) || (note.own && found(note.label, term)))).filter(Boolean))];
}

// How many of the terms a bundle's login or secret name carries: the matches a person most likely means come first.
const nameHits = (bundle, terms) => terms.filter((term) => found(bundle.login, term) || found(bundle.name, term)).length;
export const byRelevance = (terms) => (left, right) =>
  nameHits(right, terms) - nameHits(left, terms) || left.login.localeCompare(right.login, undefined, { sensitivity: "base" }) || left.account.localeCompare(right.account) || left.index - right.index || left.secret - right.secret;

// The labels of a kind that the bundles carry, most used first, as [label, count].
export function countLabels(bundles, labelsOf) {
  const counts = new Map();
  for (const bundle of bundles) for (const label of new Set(labelsOf(bundle))) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]));
}
export const tagsOf = (bundle) => [...bundle.login_tags, ...bundle.tags];
