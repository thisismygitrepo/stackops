import { type CurrentState, type Latest, UPDATE_HASH, UPDATE_PATH, UPDATE_TITLE, optionsFrom, readEffects, readLatest, readState, runArguments } from "./update/words";
import { type ActionTask, type RunningTask, type CompletedTask, confirmUpdate, runBanner, snapshot } from "./update/run";
import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import "../../../styles/machine_update.css";
import { h, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { staleKeeper } from "../../data";
import { backLink } from "../../space_kit";
import { button, notice, skeleton } from "../../widgets";
import { createFacts } from "./update/facts";
import { createHero } from "./update/hero";
import { createNews } from "./update/news";
import { createPlan } from "./update/plan";
import { installBanner } from "./install/outcome";
import { createInstallPart } from "./install/part";
import { PART_HASHES } from "./install/words";
import { blockerOf, cautionOf, verdictOf } from "./update/verdict";
import { orRestart } from "../../server_restart";

let page: ReturnType<typeof createUpdatePage> | null = null;
let arrival: Preset = {};
let opening: { part: keyof typeof PART_HASHES; preset: Preset } | null = null;

// Update StackOps is a page of its own at #/machine/update, not a sheet: what matters most is shown after the run has ended (what changed, and
// that the web UI has to be restarted), and a sheet is gone by then. Opening it again, from a card or from Home, starts from the choices given.
export function open(_context: AppContext, { preset }: { preset: Preset }) {
  if (page) page.adopt(preset ?? {});
  else arrival = preset ?? {};
  location.hash = UPDATE_HASH;
}

// The two tools that are parts of this page and have no page of their own (install/tool_install.ts, install/tool_clone.ts): where StackOps
// comes from, and getting its source. With the page on show the part is brought up at once; otherwise its address leads here and `show` does it.
export function openPart(part: keyof typeof PART_HASHES, preset: Preset) {
  if (page && !page.element.closest("[hidden]")) return page.arrive(part, preset);
  opening = { part, preset };
  location.hash = PART_HASHES[part];
}

export function createPart(context: AppContext) {
  page ??= createUpdatePage(context, arrival);
  return page;
}

function createUpdatePage({ activity, tools }: AppContext, preset: Preset) {
  const options = optionsFrom(preset);
  let state: CurrentState | null = null;
  let latest: Latest | null = null;
  let effects: Wire.UpdateEffects | null = null;
  let failure = "";
  let run: RunningTask | CompletedTask | null = null;
  let starting = false;
  let ticket = 0;
  let bannerShown = "";

  const hero = createHero({ onUpdate: update });
  const news = createNews({ onRetry: () => load(true) });
  const facts = createFacts({ onChange: () => install.arrive("install", {}) });
  const plan = createPlan({ options, onChange: paintChoices });
  const install = createInstallPart({
    activity, tools, follow, getEffects: () => effects, isBusy: () => starting || run?.phase === "running",
    onState(fresh) {
      state = fresh;
      paint();
    },
  });
  const bannerHolder = h("div");
  const problem = h("div");
  const waiting = h("div", { class: "machine-update-waiting" }, skeleton(1, "card"), skeleton(3, "row"));
  // The cards lie in a grid whose rows depend on where the install comes from (machine_update.css): with a source folder, that folder stands
  // beside what is new and the install's own facts go to the bottom. Where StackOps comes from, and the switch, sits under what the update does.
  const grid = h("div", { class: "machine-update-grid" }, news.element, facts.folder, plan.element, install.element, facts.install);
  const body = h("div", { class: "machine-update-body", hidden: true }, bannerHolder, hero.element, grid);
  const again = button({ label: "Check again", glyph: "refresh", title: "Reads this machine again and asks the network afresh", onclick: () => load(true) });
  const element = h(
    "div",
    { class: "machine-update", hidden: true },
    h(
      "header",
      { class: "view-head" },
      h("div", { class: "view-title" }, backLink("#/machine", "Machine"), h("h1", { text: UPDATE_TITLE }), h("p", { text: "What is installed here, what is newer, and one button to bring this machine up to date. Further down, switch between the released package and a source folder." })),
      h("div", { class: "view-actions" }, agentButton(activity, { commands: [UPDATE_PATH] }), again, button({ label: "All options", glyph: "sliders", title: "The update command's own form, with every option it has", onclick: () => tools.open(UPDATE_PATH, { plain: true }) })),
    ),
    problem,
    waiting,
    body,
  );

  // The part that follows the switches. The options go first: one that does not apply on this machine switches itself off there.
  function paintChoices() {
    if (state === null) return;
    plan.paint({ state, effects });
    const busy = starting || run?.phase === "running";
    hero.paint({ state, verdict: verdictOf(state, latest), blocker: blockerOf(state, latest, options), caution: cautionOf(state, latest, options), options, busy, updating: busy && (run?.kind ?? "update") === "update" });
    install.paint({ state, busy });
  }

  function paint() {
    waiting.hidden = state !== null || failure !== "";
    body.hidden = state === null;
    problem.replaceChildren(
      ...(failure
        ? [notice({ glyph: "alert", tone: "bad", title: "This machine's install could not be read", body: failure, action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: () => load(false) })) })]
        : []),
    );
    if (state === null) return;
    grid.dataset.route = state.route;
    paintChoices();
    news.paint({ state, latest });
    facts.paint({ state, latest });
    // The banner is only drawn again when what it says changed, so it does not replay its entrance each time a lookup arrives.
    const bannerNow = JSON.stringify([run, state.restart_needed]);
    if (bannerNow === bannerShown) return;
    bannerShown = bannerNow;
    const onReveal = () => run && activity.reveal(run.id);
    const onDismiss = () => {
      run = null;
      paint();
    };
    // A switch or a download says what it did in its own words; an update, and the reminder to restart with no run at all, are the page's.
    const banner = run && run.kind !== "update"
      ? installBanner({ run, state, onReveal, onDismiss, onInstallFrom: (path) => install.openSource({ directory: path, install_editable: "on" }) })
      : runBanner({ run, state, onReveal, onDismiss });
    bannerHolder.replaceChildren(...(banner ? [banner] : []));
  }

  // In steps: this machine first, which is quick, and then the two slower lookups, each shown as it arrives. A newest-version lookup that
  // cannot even be asked is shown the way a network that is down is, with what the server said.
  async function load(fresh: boolean) {
    const mine = (ticket += 1);
    let next;
    element.classList.add("loading");
    try {
      next = await readState();
      if (mine !== ticket) return;
      state = next;
      failure = "";
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (mine !== ticket) return;
      state = null;
      failure = error.message;
      keeper.spoil();
      element.classList.remove("loading");
      paint();
      return;
    }
    paint();
    install.load(fresh);
    if (effects === null || fresh) {
      readEffects().then((answer) => {
        if (mine !== ticket) return;
        effects = answer;
        paintChoices();
      }, () => {});
    }
    const answer = await readLatest(fresh).catch((error: Error): Latest => ({ source: next.route === "index" ? "index" : "github", trouble: "server", problem: error.message, version: "", released_at: "", page: "", standing: "unknown", releases: [], commits: [], more: false }));
    if (mine !== ticket) return;
    latest = answer;
    element.classList.remove("loading");
    paint();
  }

  async function update() {
    if (starting || run?.phase === "running" || state === null) return;
    starting = true;
    paintChoices();
    try {
      // What the person agrees to is read at this moment, not when the page was drawn: files change while it is open.
      state = await readState();
      paint();
      if (blockerOf(state, latest, options)) return;
      const ask = agentButton(
        activity,
        { title: "Confirm the update", commands: [UPDATE_PATH], notes: [`The update about to run is \`stackops ${runArguments(options).join(" ")}\`.`], ideas: ["What will this update change on my machine?"] },
        { small: true },
      );
      if ((options.settings || options.developer) && !(await confirmUpdate({ state, effects, options, ask }))) return;
      await follow({ kind: "update", title: UPDATE_TITLE, emoji: "🔄", arguments: runArguments(options) });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    } finally {
      starting = false;
      paintChoices();
    }
  }

  // Runs one of the page's commands as a task to watch and keeps the banner on it: the update, a switch of where StackOps comes from, or
  // getting the source. `kind` picks the banner's words, `extra` is kept with the run for them, and `settle` reads what only that kind needs
  // once the task has ended.
  async function follow(action: ActionTask) {
    if (!state) return;
    const { title, emoji, arguments: taskArguments, settle, ...extra } = action;
    const before = snapshot(state);
    const task = await activity.start({ title, emoji, arguments: taskArguments, interactive: true, reveal: true });
    const running: RunningTask = { phase: "running", id: task.id, before, ...extra };
    run = running;
    starting = false;
    paint();
    const outcome = await task.done;
    // The banner says what changed, so this machine is read again first; a read that fails leaves the comparison out.
    const after = await readState().catch(() => null);
    if (after) state = after;
    run = { ...running, ...(settle ? await settle() : {}), phase: "done", after: after && snapshot(after), exitCode: outcome.exit_code, stopped: Boolean(outcome.stopped), finishedAt: outcome.finished_at ?? Date.now() / 1000 };
    paint();
    if (!element.closest("[hidden]")) element.closest(".stage")?.scrollTo({ top: 0, behavior: "smooth" });
    // What is new is asked again as well, without waiting for it: the answer from before the run no longer holds.
    load(false);
  }

  const keeper = staleKeeper(element, () => load(false));
  return {
    element,
    arrive: install.arrive,
    // Every visit reads this machine again: the source folder changes outside this app, and the read is quick. An address that goes on to
    // one of the page's two tools, or a tool opened while the page was not on show, brings that part up.
    show(rest: string[]) {
      keeper.load();
      const part = rest[0] === "install" || rest[0] === "source" ? rest[0] : opening?.part;
      if (part) install.arrive(part, opening?.part === part ? opening.preset : {});
      opening = null;
    },
    adopt(given: Preset) {
      Object.assign(options, optionsFrom(given));
      paintChoices();
    },
  };
}
