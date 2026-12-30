import type * as W from "../../../../api/contracts";
import { asError, HttpError, request, state } from "../../../../scripts/state";
import type { AppContext, Preset } from "../../context";
import type { Activity } from "../../activity";
import "../../../styles/terminal_multiplexer.css";
import { h, icon, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import { markStale, staleKeeper } from "../../data";
import { replay, rise } from "../../motion";
import { backLink, editButton } from "../../space_kit";
import { button, notice, sectionHead, skeleton } from "../../widgets";
import { plural, titleOf } from "../../words";
import { multiplexerCard } from "./multiplexer/card";
import { defaultTile } from "./multiplexer/defaults";
import { ADDRESS, API, LEDE, PATH, ROLES, ROLE_IDS, isReady, standingOf, wordsOf } from "./multiplexer/words";
import { restartOffer } from "../../server_restart";

const RANKS: Record<string, number> = { ready: 0, problem: 1, missing: 2, unsupported: 3 };
const SETTINGS = { title: "the StackOps settings", kind: "config" };
// What whoever opened the tool filled in, by the command's parameter names (`session`, `agent`), until the page shows it.
let proposed: Preset = {};

// The page stands in for the command's form. A choice handed over is marked on its card, with the keyboard on its button, and is never saved unasked.
export function open(_context: AppContext, { preset }: { preset: Preset }) {
  proposed = preset ?? {};
  // Already there: the address does not change, so the page is told to show itself again.
  if (location.hash === ADDRESS) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = ADDRESS;
}

// Sessions › Multiplexer, at #/sessions/multiplexer: the two defaults as they stand, and every multiplexer as a card that one click picks.
// The overview arrives first; what is running in each multiplexer is asked for one at a time and fills in as it comes.
// #/sessions/multiplexer/session and …/agent land on that default: the address whoever sends someone here to pick the one still unpicked uses.
export function createPart({ activity, tools }: { activity: Activity; tools: AppContext["tools"] }) {
  const { platform } = state.boot;
  // What is running in each multiplexer, by name. An answer stays on show while the next one is on its way.
  const running = new Map<string, W.RunningView>();
  const cards = new Map<string, ReturnType<typeof multiplexerCard>>();
  let overview: W.MultiplexerOverview;
  let tiles: ReturnType<typeof defaultTile>[] = [];
  let marked: Preset = {};
  let ticket = 0;
  let saving = false;
  let risen = false;
  let spot: W.MultiplexerRole | "" = "";

  const defaults = h("div", { class: "mux-defaults" }, skeleton(2, "card"));
  const grid = h("div", { class: "mux-grid" }, skeleton(5, "card"));
  const count = h("span", { class: "count" });
  const lead = h("div");
  const failure = h("div");
  const listing = h("section", { class: "block" }, sectionHead("On this machine", count), lead, grid);
  const again = button({ label: "Check again", glyph: "refresh", title: "Read the settings and what is running once more", onclick: () => keeper.load() });
  again.classList.add("mux-again");

  function paintRunning(name: string) {
    cards.get(name)?.setRunning(running.get(name));
    if (overview.session.name === name) tiles[0].setRunning(running.get(name));
  }

  // The cards are made anew each time, so the keyboard's place is noted first and given back: the same button if it is still there, or its card.
  function paint() {
    const { multiplexers, capabilities } = overview;
    const rank = (item: W.MultiplexerView) => RANKS[standingOf(item, platform).id];
    const held = document.activeElement && grid.contains(document.activeElement) ? { name: document.activeElement.closest<HTMLElement>(".mux-card")!.dataset.name!, label: document.activeElement.textContent } : null;
    tiles = ROLE_IDS.map((role: W.MultiplexerRole) => defaultTile({ role, chosen: overview[role], item: multiplexers.find((item: W.MultiplexerView) => item.name === overview[role].name)!, platform, onKeep: pick }));
    defaults.replaceChildren(...tiles.map((tile) => tile.element));
    cards.clear();
    for (const item of [...multiplexers].sort((left, right) => rank(left) - rank(right))) {
      cards.set(item.name, multiplexerCard({ item, capabilities, holds: ROLE_IDS.filter((role: W.MultiplexerRole) => overview[role].name === item.name), marked, platform, onPick: pick }));
    }
    grid.replaceChildren(...[...cards.values()].map((card) => card.element));
    if (held) {
      const card = cards.get(held.name)!.element;
      ([...card.querySelectorAll<HTMLButtonElement>(".mux-pick:enabled")].find((control: HTMLButtonElement) => control.textContent === held.label) ?? card).focus({ preventScroll: true });
    }
    for (const name of running.keys()) paintRunning(name);
    count.textContent = `${multiplexers.filter(isReady).length} of ${multiplexers.length} ready to use`;
    const first = multiplexers.find((item: W.MultiplexerView) => item.name === overview.session.fallback && item.supported && item.in_catalog) ?? multiplexers.find((item: W.MultiplexerView) => item.supported && item.in_catalog);
    const install = first && h("a", { class: "btn primary", href: standingOf(first, platform).href }, icon("download", 16), h("span", { text: `Install ${wordsOf(first.name).title}` }));
    lead.replaceChildren(...(multiplexers.some((item: W.MultiplexerView) => item.installed) ? [] : [notice({ glyph: "layers", title: "No multiplexer is installed", body: "Nothing on this machine can hold a session yet. Install one of these and it can be picked here.", action: install })]));
    if (!risen) rise(grid);
    risen = true;
    if (spot) land();
  }

  // The default the address names: marked once, with the keyboard on the button that makes it the person's own choice where it has one.
  function land() {
    if (!spot) return;
    const tile = tiles[ROLE_IDS.indexOf(spot)].element;
    spot = "";
    tile.scrollIntoView({ block: "nearest" });
    replay(tile, "spot");
    tile.querySelector<HTMLButtonElement>(".mux-pick:enabled")?.focus({ preventScroll: true });
  }

  function fail(error: Error) {
    // The server answers 422 when the settings file is there and does not pass the check every StackOps command gives it.
    const unreadable = error instanceof HttpError && error.status === 422;
    const actions = h("div", { class: "dialog-actions" }, button({ label: "Try again", glyph: "refresh", small: true, onclick: () => keeper.load() }), unreadable && agentButton(activity, filePlace(SETTINGS, { notes: [`The web UI could not read this file: ${error.message}`], ideas: ["Fix what is wrong with this file"] }), { small: true }), unreadable && editButton(activity, SETTINGS, { label: "Edit the settings file", small: true }));
    // Any other failure is most often a server started before this page's routes existed, which only a restart brings in.
    if (!unreadable) actions.append(restartOffer());
    failure.replaceChildren(notice({ glyph: "alert", tone: "bad", title: unreadable ? "The StackOps settings file cannot be read" : "This didn't load", body: error.message, action: actions }));
    defaults.hidden = listing.hidden = true;
  }

  async function load() {
    const mine = (ticket += 1);
    element.classList.add("loading");
    let answer;
    try {
      answer = await request<W.MultiplexerOverview>("GET", API);
    } catch (cause) {
      const error = asError(cause);
      if (mine !== ticket) return;
      element.classList.remove("loading");
      keeper.spoil();
      return fail(error);
    }
    if (mine !== ticket) return;
    element.classList.remove("loading");
    overview = answer;
    failure.replaceChildren();
    defaults.hidden = listing.hidden = false;
    for (const item of overview.multiplexers) if (!isReady(item)) running.delete(item.name);
    paint();
    for (const { name } of overview.multiplexers.filter(isReady)) {
      request<W.RunningView>("GET", `${API}/sessions?name=${encodeURIComponent(name)}`)
        .catch((error: Error) => ({ name, count: null, names: [], problem: error.message }))
        .then((info) => {
          if (mine !== ticket) return;
          running.set(name, info);
          paintRunning(name);
        });
    }
  }

  // One default at a time, saved at once: a pick is undone by picking another. Every page is then told its data is stale, because the Sessions
  // and Agents pages list what runs in the defaults. `control` is the button that asked, which shows the wait.
  async function pick(role: W.MultiplexerRole, name: string, control: HTMLButtonElement) {
    if (saving) return;
    saving = true;
    for (const other of element.querySelectorAll<HTMLButtonElement>(".mux-pick")) other.disabled = true;
    control.classList.add("working");
    const before = overview[role].name;
    try {
      await request("PUT", `${API}/default`, { role, name });
    } catch (cause) {
      const error = asError(cause);
      toast(error.message);
      return paint();
    } finally {
      saving = false;
    }
    overview[role] = { ...overview[role], name, chosen: true };
    marked = {};
    paint();
    cards.get(name)?.element.focus({ preventScroll: true });
    // Sessions already running in the multiplexer that was the default stay there, out of the Sessions page's sight, so the message says so.
    const left = role === "session" && before !== name ? (running.get(before)?.count ?? 0) : 0;
    const kept = left > 0 ? ` The ${plural(left, "session")} in ${wordsOf(before).title} ${left === 1 ? "keeps" : "keep"} running there.` : "";
    // Keeping the built-in default changes nothing but who chose it.
    const told = before === name ? `${wordsOf(name).title} is now your choice for ${ROLES[role].label.toLowerCase()}.` : ROLES[role].saved(wordsOf(name).title);
    toast(`${told}${kept}`, "info");
    markStale();
  }

  const element = h(
    "div",
    { class: "mux", hidden: true },
    h(
      "header",
      { class: "view-head" },
      h("div", { class: "view-title" }, backLink("#/sessions", "Sessions"), h("h1", { text: titleOf(state.nodes.get(PATH)!) }), h("p", { text: LEDE })),
      h("div", { class: "view-actions" }, agentButton(activity, { commands: [PATH] }), button({ label: "All options", glyph: "sliders", title: "The same two choices as a plain form, run as a task you can watch", onclick: () => tools.open(PATH, { plain: true }) }), again),
    ),
    failure,
    defaults,
    listing,
  );
  const keeper = staleKeeper(element, load);
  return {
    element,
    show(rest: string[]) {
      const changed = Object.keys(marked).length + Object.keys(proposed).length > 0;
      marked = proposed;
      proposed = {};
      spot = ROLE_IDS.find(role => role === rest[0]) ?? "";
      if (overview && changed) paint();
      else if (overview && spot) land();
      // A page that is still loading marks the button when its cards arrive, and leaves the keyboard where it is.
      element.querySelector<HTMLButtonElement>(".mux-pick.suggested")?.focus();
      keeper.ensure();
    },
  };
}
