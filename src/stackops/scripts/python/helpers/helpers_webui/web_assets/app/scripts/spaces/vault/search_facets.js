import { h, icon } from "/assets/scripts/dom.js";
import { EXTRAS, countLabels, tagsOf } from "./search_words.js";
import { placeLabel } from "./words.js";

// How many labels of a kind are listed before the rest fold away: beside the results, and in a narrow window where they lie above them
// (the stylesheet hides the ones past the smaller number there).
const SHOWN_AT_FIRST = 12;
const SHOWN_WHEN_NARROW = 6;
const EVERYWHERE = "";

// What the results can be narrowed by, beside them: the vault file a secret is kept in, the tags on it or on its login, and its scopes. Each
// says how many of the secrets on show carry it, so a pick never ends in nothing. Tags and scopes are the command's exact selectors; what a
// caller narrowed by beyond those (a login's name, a value's name) is listed first, each with a way to take it off.
// `onChange(change)` is told what to set in the query.
export function createFacets({ onChange }) {
  const element = h("aside", { class: "vault-search-facets", "aria-label": "Narrow the results" });
  // The lists a person opened in full stay that way while the page is on show.
  const unfolded = new Set();
  let last = null;

  const group = (title, hint, content) => h("section", { class: "vault-search-facet" }, h("h2", { title: hint, text: title }), content);

  function places(query, counts) {
    const total = counts.reduce((sum, [, count]) => sum + count, 0);
    const row = (name, label, count) =>
      h("button", { class: `vault-search-place${count === 0 ? " none" : ""}`, type: "button", "aria-pressed": String(query.place === name), onclick: () => onChange({ place: name }) }, h("span", { text: label }), h("b", { text: count.toLocaleString() }));
    return h("div", { class: "vault-search-places" }, row(EVERYWHERE, "Everywhere", total), counts.map(([name, count]) => row(name, placeLabel(name), count)));
  }

  // The labels of one kind as chips: the picked ones first, then the rest by how many secrets carry them.
  function chips(name, counts, picked, hintOf) {
    const rest = counts.filter(([label]) => !picked.includes(label));
    const ordered = [...picked.map((label) => [label, counts.find(([other]) => other === label)?.[1] ?? 0]), ...rest];
    const room = Math.max(SHOWN_AT_FIRST, picked.length);
    const shown = unfolded.has(name) ? ordered : ordered.slice(0, room);
    const toggle = (label) => onChange({ [name]: picked.includes(label) ? picked.filter((other) => other !== label) : [...picked, label] });
    return h(
      "div",
      { class: `vault-search-chips${unfolded.has(name) ? " unfolded" : ""}` },
      shown.map(([label, count]) => h("button", { class: "chip-button", type: "button", "aria-pressed": String(picked.includes(label)), title: hintOf(label), onclick: () => toggle(label) }, h("span", { text: label }), h("b", { text: String(count) }))),
      ordered.length > Math.max(SHOWN_WHEN_NARROW, picked.length) &&
        h("button", {
          class: `vault-search-more${ordered.length > room ? "" : " narrow-only"}`, type: "button", text: unfolded.has(name) ? "Show fewer" : `Show all ${ordered.length}`,
          onclick: () => {
            if (!unfolded.delete(name)) unfolded.add(name);
            paint(last);
          },
        }),
    );
  }

  function extras(query) {
    const items = EXTRAS.flatMap(([name, words]) => (Array.isArray(query[name]) ? query[name].map((value) => [name, words, value]) : query[name] ? [[name, words, query[name]]] : []));
    if (items.length === 0) return null;
    const without = (name, value) => (Array.isArray(query[name]) ? query[name].filter((other) => other !== value) : "");
    return group(
      "Narrowed to", "What this search was opened with",
      h("div", { class: "vault-search-chips" }, items.map(([name, words, value]) => h("button", { class: "chip-button", type: "button", "aria-pressed": "true", title: "Take this off", onclick: () => onChange({ [name]: without(name, value) }) }, h("span", { text: `${words} ${value}` }), icon("close", 12)))),
    );
  }

  // `placeCounts` is [file name, how many matches it holds] for every file that holds a secret, and `shown` the matches of the chosen place.
  function paint(given) {
    last = given;
    const { query, placeCounts, shown } = given;
    const tags = countLabels(shown, tagsOf);
    const scopes = countLabels(shown, (bundle) => bundle.scopes);
    element.replaceChildren(
      ...[
        extras(query),
        placeCounts.length > 1 && group("Kept in", "The vault file a secret is in", places(query, placeCounts)),
        (tags.length > 0 || query.tags.length > 0) && group("Tags", "On the secret or on its login", chips("tags", tags, query.tags, (label) => `Only the secrets tagged ${label}, themselves or through their login`)),
        (scopes.length > 0 || query.scopes.length > 0) && group("Scopes", "What a secret is meant for", chips("scopes", scopes, query.scopes, (label) => `Only the secrets meant for ${label}`)),
      ].filter(Boolean),
    );
    element.hidden = !element.hasChildNodes();
  }

  return { element, paint };
}
