import { type SearchQuery, type FacetTags, EXTRAS, countLabels, tagsOf } from "./search_words";
import { h, icon } from "../../../../scripts/dom";
import { placeLabel } from "./words";

type Facets = { query: SearchQuery; placeCounts: [string, number][]; shown: FacetTags[] };
type Extra = typeof EXTRAS[number][0];

// How many labels of a kind are listed before the rest fold away.
const SHOWN_AT_FIRST = 8;
const EVERYWHERE = "";

// What the list of logins can be narrowed by, in a row above it: the vault file a login is kept in, the tags on it or on its secrets, and
// their scopes. Each says how many of the logins on show carry it, so a pick never ends in nothing. Tags and scopes are the command's exact
// selectors; what a caller narrowed by beyond those (a login's name, a value's name) is listed first, each with a way to take it off.
// `onChange(change)` is told what to set in the query.
export function createFacets({ onChange }: { onChange(values: Partial<SearchQuery>): void }) {
  const element = h("aside", { class: "vault-search-facets", "aria-label": "Narrow the results" });
  // The lists a person opened in full stay that way while the page is on show.
  const unfolded = new Set<string>();
  let last: Facets;

  const group = (title: string, hint: string, content: HTMLElement) => h("section", { class: "vault-search-facet" }, h("h2", { title: hint, text: title }), content);

  function places(query: SearchQuery, counts: [string, number][]) {
    const total = counts.reduce((sum, [, count]) => sum + count, 0);
    const row = (name: string, label: string, count: number) =>
      h("button", { class: `vault-search-place${count === 0 ? " none" : ""}`, type: "button", "aria-pressed": String(query.place === name), onclick: () => onChange({ place: name }) }, h("span", { text: label }), h("b", { text: count.toLocaleString() }));
    return h("div", { class: "vault-search-places" }, row(EVERYWHERE, "Everywhere", total), counts.map(([name, count]) => row(name, placeLabel(name), count)));
  }

  // The labels of one kind as chips: the picked ones first, then the rest by how many secrets carry them.
  function chips(name: "tags" | "scopes", counts: [string, number][], picked: string[], hintOf: (label: string) => string) {
    const rest = counts.filter(([label]) => !picked.includes(label));
    const ordered = [...picked.map<[string, number]>((label) => [label, counts.find(([other]) => other === label)?.[1] ?? 0]), ...rest];
    const room = Math.max(SHOWN_AT_FIRST, picked.length);
    const shown = unfolded.has(name) ? ordered : ordered.slice(0, room);
    const toggle = (label: string) => onChange({ [name]: picked.includes(label) ? picked.filter((other) => other !== label) : [...picked, label] });
    return h(
      "div",
      { class: `vault-search-chips${unfolded.has(name) ? " unfolded" : ""}` },
      shown.map(([label, count]) => h("button", { class: "chip-button", type: "button", "aria-pressed": String(picked.includes(label)), title: hintOf(label), onclick: () => toggle(label) }, h("span", { text: label }), h("b", { text: String(count) }))),
      ordered.length > room &&
        h("button", {
          class: "vault-search-more", type: "button", text: unfolded.has(name) ? "Show fewer" : `Show all ${ordered.length}`,
          onclick: () => {
            if (!unfolded.delete(name)) unfolded.add(name);
            paint(last);
          },
        }),
    );
  }

  function extras(query: SearchQuery) {
    const items = EXTRAS.flatMap<[Extra, string, string]>(([name, words]) => (Array.isArray(query[name]) ? query[name].map((value) => [name, words, value]) : query[name] ? [[name, words, query[name]]] : []));
    if (items.length === 0) return null;
    const without = (name: Extra, value: string) => (Array.isArray(query[name]) ? query[name].filter((other) => other !== value) : "");
    return group(
      "Narrowed to", "What this search was opened with",
      h("div", { class: "vault-search-chips" }, items.map(([name, words, value]) => h("button", { class: "chip-button", type: "button", "aria-pressed": "true", title: "Take this off", onclick: () => onChange({ [name]: without(name, value) }) }, h("span", { text: `${words} ${value}` }), icon("close", 12)))),
    );
  }

  // `placeCounts` is [file name, how many of the logins a search found it holds] for every file that holds a login, and `shown` the labels
  // of each login on show: `login_tags`, with the `tags` and `scopes` of its secrets that are.
  function paint(given: Facets) {
    last = given;
    const { query, placeCounts, shown } = given;
    const tags = countLabels(shown, tagsOf);
    const scopes = countLabels(shown, (bundle) => bundle.scopes);
    element.replaceChildren(
      ...[
        extras(query),
        placeCounts.length > 1 && group("Kept in", "The vault file a login is in", places(query, placeCounts)),
        (tags.length > 0 || query.tags.length > 0) && group("Tags", "On the login or on its secrets", chips("tags", tags, query.tags, (label) => `Only the secrets tagged ${label}, themselves or through their login`)),
        (scopes.length > 0 || query.scopes.length > 0) && group("Scopes", "What a secret is meant for", chips("scopes", scopes, query.scopes, (label) => `Only the secrets meant for ${label}`)),
      ].filter((node) => !!node),
    );
    element.hidden = !element.hasChildNodes();
  }

  return { element, paint };
}
