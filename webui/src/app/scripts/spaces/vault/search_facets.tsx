import { useState } from "react";
import { type SearchQuery, type FacetTags, EXTRAS, countLabels, tagsOf } from "./search_words";
import { icon } from "../../../../scripts/dom";
import { placeGlyph, placeLabel } from "./words";

type Facets = { query: SearchQuery; placeCounts: [string, number][]; shown: FacetTags[] };
type Extra = (typeof EXTRAS)[number][0];

// How many labels of a kind are listed before the rest fold away.
const SHOWN_AT_FIRST = 8;
const EVERYWHERE = "";

// What the list of logins can be narrowed by, in a row above it: the vault file a login is kept in, the tags on it or on its secrets, and
// their scopes. Each says how many of the logins on show carry it, so a pick never ends in nothing. Tags and scopes are the command's exact
// selectors; what a caller narrowed by beyond those (a login's name, a value's name) is listed first, each with a way to take it off.
// `onChange(change)` is told what to set in the query.
export function SearchFacets({ query, placeCounts, shown, onChange }: Facets & { onChange(values: Partial<SearchQuery>): void }) {
  const [unfolded, setUnfolded] = useState(new Set<string>());

  const group = (title: string, hint: string, content: React.ReactNode) => (
    <section key={title} className="vault-search-facet">
      <h2 title={hint}>{title}</h2>
      {content}
    </section>
  );

  function places(query: SearchQuery, counts: [string, number][]) {
    const total = counts.reduce((sum, [, count]) => sum + count, 0);
    const row = (name: string, label: string, count: number) => (
      <button
        key={name}
        className={`vault-search-place${count === 0 ? " none" : ""}`}
        type="button"
        aria-pressed={query.place === name}
        onClick={() => onChange({ place: name })}
      >
        {name !== EVERYWHERE && icon(placeGlyph(name), 13)}
        <span>{label}</span>
        <b>{count.toLocaleString()}</b>
      </button>
    );
    return (
      <div className="vault-search-places">
        {row(EVERYWHERE, "Everywhere", total)}
        {counts.map(([name, count]) => row(name, placeLabel(name), count))}
      </div>
    );
  }

  // The labels of one kind as chips: the picked ones first, then the rest by how many secrets carry them.
  function chips(name: "tags" | "scopes", counts: [string, number][], picked: string[], hintOf: (label: string) => string) {
    const rest = counts.filter(([label]) => !picked.includes(label));
    const ordered = [...picked.map<[string, number]>(label => [label, counts.find(([other]) => other === label)?.[1] ?? 0]), ...rest];
    const room = Math.max(SHOWN_AT_FIRST, picked.length);
    const shown = unfolded.has(name) ? ordered : ordered.slice(0, room);
    const toggle = (label: string) => onChange({ [name]: picked.includes(label) ? picked.filter(other => other !== label) : [...picked, label] });
    return (
      <div className={`vault-search-chips${unfolded.has(name) ? " unfolded" : ""}`}>
        {shown.map(([label, count], index) => (
          <button
            key={index}
            className="chip-button"
            type="button"
            aria-pressed={picked.includes(label)}
            title={hintOf(label)}
            onClick={() => toggle(label)}
          >
            <span>{label}</span>
            <b>{String(count)}</b>
          </button>
        ))}
        {ordered.length > room && (
          <button
            className="vault-search-more"
            type="button"
            onClick={() => {
              const next = new Set(unfolded);
              if (!next.delete(name)) next.add(name);
              setUnfolded(next);
            }}
          >
            {unfolded.has(name) ? "Show fewer" : `Show all ${ordered.length}`}
          </button>
        )}
      </div>
    );
  }

  function extras(query: SearchQuery) {
    const items = EXTRAS.flatMap<[Extra, string, string]>(([name, words]) =>
      Array.isArray(query[name]) ? query[name].map(value => [name, words, value]) : query[name] ? [[name, words, query[name]]] : [],
    );
    if (items.length === 0) return null;
    const without = (name: Extra, value: string) => (Array.isArray(query[name]) ? query[name].filter(other => other !== value) : "");
    return group(
      "Narrowed to",
      "What this search was opened with",
      <div className="vault-search-chips">
        {items.map(([name, words, value], index) => (
          <button
            key={index}
            className="chip-button"
            type="button"
            aria-pressed="true"
            title="Take this off"
            onClick={() => onChange({ [name]: without(name, value) })}
          >
            <span>{`${words} ${value}`}</span>
            {icon("close", 12)}
          </button>
        ))}
      </div>,
    );
  }

  // `placeCounts` is [file name, how many of the logins a search found it holds] for every file that holds a login, and `shown` the labels
  // of each login on show: `login_tags`, with the `tags` and `scopes` of its secrets that are.
  const tags = countLabels(shown, tagsOf);
  const scopes = countLabels(shown, bundle => bundle.scopes);
  const groups = [
    extras(query),
    placeCounts.length > 1 && group("Kept in", "The vault file a login is in", places(query, placeCounts)),
    (tags.length > 0 || query.tags.length > 0) &&
      group(
        "Tags",
        "On the login or on its secrets",
        chips("tags", tags, query.tags, label => `Only the secrets tagged ${label}, themselves or through their login`),
      ),
    (scopes.length > 0 || query.scopes.length > 0) &&
      group(
        "Scopes",
        "What a secret is meant for",
        chips("scopes", scopes, query.scopes, label => `Only the secrets meant for ${label}`),
      ),
  ].filter(Boolean);
  return (
    groups.length > 0 && (
      <aside className="vault-search-facets" aria-label="Narrow the results">
        {groups}
      </aside>
    )
  );
}
