import { h } from "/assets/scripts/dom.js";
import { agentButton } from "../../agent_ask.js";
import { PLACES } from "../../agent_places.js";
import { markStale, staleKeeper } from "../../data.js";
import { button, iconButton, searchInput, skeleton } from "../../widgets.js";
import { readBundles, readMatches, readValue } from "./search_api.js";
import { createFacets } from "./search_facets.js";
import { createList } from "./search_list.js";
import { brokenNotes, emptyNotice, tallyOf } from "./search_states.js";
import { LOAD_PATH, PATH, ROTATE_PATH, SEARCH_HASH, blankQuery, bundlePreset, byRelevance, isNarrowed, presetOf, queryOf, termsOf } from "./search_words.js";
import { loadProblem, partHead, showInList } from "./tools_kit.js";

// The page's stylesheet comes with the page, on its first visit, and the page waits for it, so it is never drawn bare.
const STYLES = "/assets/app/styles/vault_search.css";
if (!document.querySelector(`link[href="${STYLES}"]`)) await new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));

let page = null;
// What whoever opened the page asked it to look for. The page takes it when it is next shown.
let arrival = null;

// `devops vault search` as a page, at #/vault/search: every secret of the vault files, narrowed as the person types. It is a page and not a
// sheet because a search is something to look through and come back to, with what was typed still there. A caller's `preset` holds the
// command's values; one that names a file of the person's own choosing goes to the command's own form, which is the only place that can read it.
export function open({ tools }, { preset = {} }) {
  if (preset.custom_path) return tools.open(PATH, { plain: true, preset });
  if (Object.keys(preset).length > 0) arrival = queryOf(preset);
  if (location.hash === SEARCH_HASH) page?.arrive();
  else location.hash = SEARCH_HASH;
}

export function createPart(context) {
  page ??= createSearchPage(context);
  return page;
}

function createSearchPage({ activity, tools }) {
  // `files` by name and every bundle, as last read. `matched` is the ids the command's matching selected, or null while nothing is asked for.
  let data = null;
  let query = blankQuery();
  let matched = null;
  let shown = [];
  let ticket = 0;
  let pending = null;
  // Set when the search itself changed, so the results start from their top again.
  let fresh = true;

  const search = searchInput({ placeholder: "Search by login, account, tag, scope or the name of a value", oninput: (value) => change({ text: value }) });
  const clear = iconButton("close", "Clear the search", () => showAll());
  search.element.append(clear, h("span", { class: "vault-search-keys-hint" }, h("kbd", { text: "↑" }), h("kbd", { text: "↓" }), "to move", h("kbd", { text: "Enter" }), "to open"));
  const tally = h("p", { class: "vault-search-tally" });
  const everything = button({ label: "Show everything", small: true, tone: "ghost", onclick: () => showAll() });
  const loadThese = button({ label: "Load these into a terminal", glyph: "terminal", small: true, tone: "primary", title: "Opens the tool that makes these secrets' values available to a terminal or a program", onclick: () => tools.open(LOAD_PATH, { preset: presetOf(query, shown.length > 1, data.files) }) });
  const facets = createFacets({ onChange: change });
  const list = createList({
    read: (bundle, key) =>
      readValue(bundle, key.name, data.files.get(bundle.source).version).catch((error) => {
        // The file changed after the list was read, so the place no longer names this secret: everything is read again.
        if (error.status === 409 || error.status === 404) markStale();
        throw error;
      }),
    onEscape: () => search.input.focus({ preventScroll: true }),
    actions: {
      load: (bundle) => tools.open(LOAD_PATH, { preset: bundlePreset(bundle, data.bundles, data.files) }),
      replace: (bundle) => tools.open(ROTATE_PATH, { preset: bundlePreset(bundle, data.bundles, data.files) }),
      showLogin: (bundle) => showInList({ key: `${bundle.source}\n${bundle.index}` }),
    },
  });
  const failure = h("div");
  const broken = h("div", { class: "vault-search-broken" });
  const waiting = h("div", { class: "vault-search-waiting" }, skeleton(6, "row"));
  const loadLabel = loadThese.querySelector("span");
  const summary = h("div", { class: "vault-search-summary" }, tally, h("span", { class: "spacer" }), everything, loadThese);
  const body = h("div", { class: "vault-search-body", hidden: true }, facets.element, h("div", { class: "vault-search-main" }, summary, list.element));
  const element = h(
    "div",
    { class: "vault-search", hidden: true },
    partHead({
      title: "Search the vault", lede: "Find a secret by any word written on it. Values are never searched, and none is read into this page until you ask to see or copy it.",
      actions: [
        agentButton(activity, { ...PLACES.vault, title: "Search the vault", commands: [PATH], about: "Finding secrets in the vault files by the words on them: the login, its account, tags, scopes and the names of the values. What the command calls a secret bundle is one secret inside a login.", ideas: ["Which of my secrets hold a GitHub token?"] }),
        button({ label: "All options", glyph: "sliders", title: "The command's own form, with every option it has", onclick: () => tools.open(PATH, { plain: true, preset: data ? presetOf(query, shown.length > 1, data.files) : {} }) }),
      ],
    }),
    h("div", { class: "vault-search-bar" }, search.element),
    failure,
    broken,
    waiting,
    body,
  );

  function change(given) {
    Object.assign(query, given);
    fresh = true;
    // Where a secret is kept is narrowed here, from what is already matched; anything else asks the command's matching again.
    if (Object.keys(given).every((name) => name === "place")) paint();
    else match();
  }

  function showAll() {
    query = blankQuery();
    search.input.value = "";
    fresh = true;
    match();
    search.input.focus({ preventScroll: true });
  }

  function paint() {
    const terms = termsOf(query.text);
    const found = matched ? data.bundles.filter((bundle) => matched.has(bundle.id)) : data.bundles;
    const places = [...data.files.keys()].filter((name) => data.bundles.some((bundle) => bundle.source === name));
    if (!places.includes(query.place)) query.place = "";
    shown = found.filter((bundle) => !query.place || bundle.source === query.place).sort(byRelevance(terms));
    const narrowed = isNarrowed(query);
    facets.paint({ query, placeCounts: places.map((name) => [name, found.filter((bundle) => bundle.source === name).length]), shown });
    tally.replaceChildren(...tallyOf({ shown: shown.length, total: data.bundles.length, files: places.length }));
    summary.hidden = data.bundles.length === 0;
    clear.hidden = query.text === "";
    everything.hidden = !narrowed && !query.place;
    loadThese.hidden = !narrowed || shown.length === 0;
    loadLabel.textContent = shown.length === 1 ? "Load it into a terminal" : `Load these ${shown.length} into a terminal`;
    list.show({
      groups: places.map((name) => [name, shown.filter((bundle) => bundle.source === name)]).filter(([, bundles]) => bundles.length > 0),
      terms, query, files: data.files, fresh,
      empty: shown.length === 0 ? emptyNotice({ data, query, elsewhere: found.length, activity, showAll, lookEverywhere: () => change({ place: "" }) }) : null,
    });
    fresh = false;
  }

  // Which secrets match is the command's to say, so every change of the search asks the server; an answer that was overtaken is dropped.
  async function match() {
    pending?.abort();
    pending = null;
    if (!data) return;
    if (!isNarrowed(query)) {
      matched = null;
      return paint();
    }
    const mine = (pending = new AbortController());
    try {
      const answer = await readMatches(query, mine.signal);
      if (pending !== mine) return;
      // The files are not the ones the list was read from any more, so the ids would name other secrets.
      if (Object.keys(answer.versions).length !== data.files.size || [...data.files.values()].some((file) => answer.versions[file.name] !== file.version)) return load();
      matched = new Set(answer.ids);
      failure.replaceChildren();
      paint();
    } catch (error) {
      if (pending === mine) failure.replaceChildren(loadProblem(error, { retry: load, tools, path: PATH }));
    }
  }

  async function load() {
    const mine = (ticket += 1);
    try {
      const answer = await readBundles();
      if (mine !== ticket) return;
      data = { files: new Map(answer.files.map((file) => [file.name, file])), bundles: answer.bundles };
      failure.replaceChildren();
      broken.replaceChildren(...brokenNotes(answer.files, tools));
      waiting.hidden = true;
      body.hidden = false;
      takeArrival();
      await match();
    } catch (error) {
      if (mine !== ticket) return;
      keeper.spoil();
      data = null;
      waiting.hidden = true;
      body.hidden = true;
      broken.replaceChildren();
      failure.replaceChildren(loadProblem(error, { retry: load, tools, path: PATH }));
    }
  }

  function takeArrival() {
    if (!arrival) return;
    query = arrival;
    arrival = null;
    search.input.value = query.text;
    fresh = true;
  }

  // The keys work the results from the search box, so the hands stay where the typing is. Escape puts away the open secret first, then
  // what was typed.
  search.input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") list.step(event.key === "ArrowDown" ? 1 : -1, false);
    else if (event.key === "Enter") list.openCurrent();
    else if (event.key === "Escape" && list.closeOpen()) search.input.focus({ preventScroll: true });
    else if (event.key === "Escape" && query.text !== "") change({ text: (search.input.value = "") });
    else return;
    event.preventDefault();
  });

  const keeper = staleKeeper(element, load);
  return {
    element,
    arrive() {
      takeArrival();
      match();
      search.input.focus({ preventScroll: true });
    },
    // Every visit reads the files again: they change outside this app, and the reading is quick. Values that were on show are covered first.
    show() {
      list.cover();
      keeper.load();
      search.input.focus({ preventScroll: true });
    },
  };
}
