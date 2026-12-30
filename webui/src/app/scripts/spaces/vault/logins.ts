import { HttpError } from "../../../../scripts/state";
import { type LoginHit, emptyVault, readVault } from "./logins_read";
import { type SearchQuery, LOAD_PATH, PATH, ROTATE_PATH, blankQuery, bundlePreset, isNarrowed, nameHits, presetOf, termsOf } from "./search_words";
import type { AppContext } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { h, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { LOGIN_PLACE } from "../../agent_places";
import { markStale } from "../../data";
import { createPanel } from "../../live_panel";
import { rise } from "../../motion";
import { segmented } from "../../widgets";
import { plural } from "../../words";
import { createSearchBar } from "./login_bar";
import { addLogin, openLoginEditor } from "./login_editor";
import { loginRow } from "./login_list";
import { removeLogin } from "./login_remove";
import { createLoginView } from "./login_view";
import { readMatches, readValue } from "./search_api";
import { createFacets } from "./search_facets";
import { brokenNotes, emptyNotice } from "./search_states";
import { listRequest, loadProblem } from "./tools_kit";
import { REVEALS, keyOf, valueCount } from "./words";

const STEP_KEYS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

// The logins of the vault and the search of them, as one panel: the search box and what to narrow by, then the list of logins on one side
// and the chosen one in full on the other. The layout of the two sides and its class names are the saved prompts' (agents_prompts.css); what
// is the vault's own is in vault.css.
// The panel reads and changes the vault files through the server's /api/vault, not through the CLI: no command lists values with their file
// and place, and one that printed them would put every secret in a command's output. Which secrets a search selects is the command's own
// matching, asked of the server (search_api.ts), which also hands every secret's labels: what a line and the login say about a match.
// `onRead(sources)` is told the vault files each time they are read.
export function createLogins({ activity, tools, onRead }: Pick<AppContext, "activity" | "tools"> & { onRead(sources: Wire.VaultSourceView[]): void }) {
  // Kept outside the panel's render, so a refresh leaves the page as it was. How much is shown is not remembered: every start of the app begins hidden.
  let reveal: Wire.VaultReveal = "hidden";
  let query = blankQuery();
  let selected: string | null = null;
  // As last read (logins_read.ts).
  let vault = emptyVault();
  // The ids of the secrets the command's matching selected, or null while nothing is asked for.
  let matched: Set<string> | null = null;
  // The logins on show, each with its secrets that are: [{ login, hits }].
  let shown: LoginHit[] = [];
  let pending: AbortController | null = null;
  // Set by a request for one login, so a narrow window moves over to it once it is on show.
  let toReader = false;

  const list = h("div", { class: "prompt-list", role: "listbox", "aria-label": "Logins in the vault" });
  const blank = h("div", { class: "prompt-blank" });
  const failure = h("div", { class: "vault-find-failure" });
  const panes = h("div", { class: "prompt-panes", "data-pane": "list" });
  const ask = () => agentButton(activity, LOGIN_PLACE, { small: true });
  // The login a save just wrote is the one to look at once the list is back.
  const pick = (saved: { source: string; index: number }) => (selected = keyOf(saved));
  const add = () => addLogin({ place: query.place || "user", reveal, ask: ask(), onSaved: pick }).catch((error: unknown) => toast(error instanceof Error ? error.message : String(error)));
  const oneSecret = (bundle: Wire.VaultSearchBundle) => ({ preset: bundlePreset(bundle, vault.bundles, vault.files) });
  const everySecret = () => ({ preset: presetOf(query, shown.reduce((total, entry) => total + entry.hits.length, 0) > 1, vault.files) });
  const view = createLoginView({
    activity,
    actions: {
      remove: (login) => removeLogin(login, vault.sources), back: () => (panes.dataset.pane = "list"), load: (bundle) => tools.open(LOAD_PATH, oneSecret(bundle)), replace: (bundle) => tools.open(ROTATE_PATH, oneSecret(bundle)),
      edit: (login) => openLoginEditor({ login, sources: vault.sources, reveal, ask: ask(), onSaved: pick }),
    },
  });
  panes.append(list, view.element, blank);
  const facets = createFacets({ onChange: change });
  const bar = createSearchBar({
    text: (text) => change({ text }), showAll, loadThese: () => tools.open(LOAD_PATH, everySecret()), options: () => tools.open(PATH, { plain: true, ...everySecret() }),
    step: (move) => step(move, false), open: () => {
      const entry = shown.find(({ login }) => keyOf(login) === selected);
      if (entry) select(entry, true);
    },
  });
  const revealPicker = segmented(REVEALS, (value) => {
    reveal = value;
    revealPicker.set(reveal);
    panel.load();
  });

  function change(given: Partial<SearchQuery>) {
    Object.assign(query, given);
    // Which vault file a login is in is narrowed here, from what is already matched; anything else asks the command's matching again.
    if (Object.keys(given).every((name) => name === "place")) paint();
    else match();
  }

  function showAll() {
    query = blankQuery();
    bar.input.value = "";
    match();
    bar.input.focus({ preventScroll: true });
  }

  // A deliberate pick, a click or Enter, also moves a narrow window over to the login.
  function select(entry: LoginHit, deliberate: boolean) {
    selected = keyOf(entry.login);
    for (const row of list.querySelectorAll<HTMLElement>(".prompt-row")) {
      row.setAttribute("aria-selected", String(row.dataset.key === selected));
      row.tabIndex = row.dataset.key === selected ? 0 : -1;
    }
    view.show(entry.login, { reveal, search: { terms: termsOf(query.text), query }, hits: isNarrowed(query) ? entry.hits.map((bundle) => bundle.id) : null });
    if (deliberate) panes.dataset.pane = "reader";
  }

  function step(move: number, focus: boolean) {
    const next = shown[Math.max(0, Math.min(shown.length - 1, shown.findIndex(({ login }) => keyOf(login) === selected) + move))];
    if (!next) return;
    select(next, false);
    const chosen = list.querySelector<HTMLElement>(`[aria-selected="true"]`);
    if (!chosen) return;
    chosen.scrollIntoView({ block: "nearest" });
    if (focus) chosen.focus();
  }
  list.addEventListener("keydown", (event) => {
    const move = STEP_KEYS[event.key];
    if (move === undefined || !(event.target instanceof Element) || !event.target.matches(".prompt-row")) return;
    event.preventDefault();
    step(move, true);
  });

  function paint() {
    const terms = termsOf(query.text);
    const narrowed = isNarrowed(query);
    const places = [...vault.files.keys()].filter((name) => vault.logins.some((login) => login.source === name));
    if (!places.includes(query.place)) query.place = "";
    // A login is on show for its secrets that match. With nothing asked for that is every login, one without a secret as well.
    const selectedIds = matched;
    const found = vault.logins.map((login) => ({ login, hits: selectedIds ? login.bundles.filter((bundle) => selectedIds.has(bundle.id)) : login.bundles })).filter((entry) => !narrowed || entry.hits.length > 0);
    // The logins a person most likely means come first: the ones whose own name, or a secret's, carries more of the words.
    shown = found.filter(({ login }) => !query.place || login.source === query.place);
    if (terms.length > 0) {
      const ranked = shown.map((entry) => ({ ...entry, score: entry.hits.reduce((best, bundle) => Math.max(best, nameHits(bundle, terms)), 0) }));
      shown = ranked.sort((left, right) => right.score - left.score);
    }
    const secrets = (entries: LoginHit[]) => entries.reduce((total, entry) => total + entry.hits.length, 0);
    facets.paint({
      query, placeCounts: places.map((name) => [name, found.filter(({ login }) => login.source === name).length]),
      shown: shown.map(({ login, hits }) => ({ login_tags: login.tags ?? [], tags: hits.flatMap((bundle) => bundle.tags), scopes: hits.flatMap((bundle) => bundle.scopes) })),
    });
    bar.paint({ narrowed, placed: query.place !== "", secrets: secrets(shown), total: vault.bundles.length, logins: shown.length });
    const read = (bundle: Wire.VaultSearchBundle, key: Wire.VaultSearchKey) =>
      readValue(bundle, key.name, vault.files.get(bundle.source)!.version).catch((error: unknown) => {
        // The file changed after the list was read, so the place no longer names this secret: everything is read again.
        if (error instanceof HttpError && (error.status === 409 || error.status === 404)) markStale();
        throw error;
      });
    list.replaceChildren(...shown.map((entry) => loginRow(entry.login, { hits: entry.hits, terms, query, narrowed, several: places.length > 1, chosen: keyOf(entry.login) === selected, onPick: () => select(entry, true), read })));
    panes.classList.toggle("empty", shown.length === 0);
    if (shown.length === 0) return blank.replaceChildren(emptyNotice({ data: vault, query, elsewhere: secrets(found), add, showAll, lookEverywhere: () => change({ place: "" }) }));
    const wanted = shown.find(({ login }) => keyOf(login) === selected);
    select(wanted ?? shown[0], false);
    if (toReader && wanted) panes.dataset.pane = "reader";
    toReader = false;
  }

  // Which secrets match is the command's to say, so every change of the search asks the server; an answer that was overtaken is dropped.
  async function match() {
    pending?.abort();
    pending = null;
    failure.replaceChildren();
    if (!isNarrowed(query)) {
      matched = null;
      return paint();
    }
    const mine = (pending = new AbortController());
    try {
      const answer = await readMatches(query, mine.signal);
      if (pending !== mine) return;
      // The files are not the ones the list was read from any more, so the ids would name other secrets.
      if (Object.keys(answer.versions).length !== vault.files.size || [...vault.files.values()].some((file) => answer.versions[file.name] !== file.version)) return panel.load();
      matched = new Set(answer.ids);
      paint();
    } catch (error) {
      if (pending === mine) failure.replaceChildren(loadProblem(error, { retry: match, tools, path: PATH }));
    }
  }

  // What a tool's view asked the list to show on the way here: a search, a word of one, or one login. Says whether anything was asked.
  function takeRequest() {
    const { term, key, query: asked } = listRequest;
    if (term === null && key === null && asked === null) return false;
    Object.assign(listRequest, { term: null, key: null, query: null });
    query = asked ?? { ...blankQuery(), text: term ?? "" };
    bar.input.value = query.text;
    if (key) selected = key;
    toReader = Boolean(key);
    // A search is something to go on typing in; a login that was asked for is something to read.
    if (!key) bar.input.focus({ preventScroll: true });
    return true;
  }
  // The same for a request made while the page is already on show.
  listRequest.arrive = () => takeRequest() && match();

  const panel = createPanel({
    title: "Logins",
    actions: [h("div", { class: "panel-quick vault-reveal", title: "How much of every secret value this page shows" }, h("span", { class: "dim", text: "Values" }), revealPicker.element)],
    load: () => readVault(reveal),
    render: (data, { setCount }) => {
      const first = vault.logins.length === 0;
      // The panes are moved into what this returns, which sends their scrolling back to the top.
      const kept = [list.scrollTop, view.scroll.scrollTop];
      vault = data;
      setCount(vault.logins.length > 0 ? `${plural(vault.logins.length, "login")} · ${plural(vault.logins.reduce((total, login) => total + valueCount(login), 0), "value")}` : "");
      onRead(vault.sources);
      revealPicker.set(reveal);
      match();
      if (first) rise(list);
      requestAnimationFrame(() => ([list.scrollTop, view.scroll.scrollTop] = kept));
      return h("div", { class: "prompts vault" }, brokenNotes([...vault.files.values()], { activity, tools }), bar.element, facets.element, bar.summary, failure, panes);
    },
  });
  panel.element.classList.add("prompts-panel");

  return {
    element: panel.element, add,
    dispose() {
      pending?.abort();
      pending = null;
      listRequest.arrive = null;
      panel.dispose();
      panel.element.remove();
    },
    show() {
      panes.dataset.pane = "list";
      const asked = takeRequest();
      panel.ensure();
      revealPicker.set(reveal);
      if (asked && vault.logins.length > 0) match();
    },
  };
}
