import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import "../../../styles/cloud_sync.css";
import { h, toast } from "../../../../scripts/dom";
import { state, HttpError } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { confirmAction, openSheet } from "../../overlays";
import { button, emojiTile, notice, skeleton } from "../../widgets";
import { titleOf } from "../../words";
import { bringIntoView, showRunWhenClosed, startWatched } from "../security/tools_run";
import { PATH, cloudPlace, planRequest, presetOf, readClouds, readPlan, readSides, runArguments, turnedPlan, type SyncModel } from "./sync_api";
import { createCloudSide } from "./sync_cloud";
import { createLocalSide } from "./sync_local";
import { createPairs, notePair, type Pair } from "./sync_pairs";
import { createPlan } from "./sync_plan";
import { outcomeCard, runCard } from "./sync_run";
import { startingModel } from "./sync_start";
import { createWay } from "./sync_way";
import { LEDE, agentPlace, confirmWords, countsOf, gapOf, roleOf } from "./sync_words";
import { olderServer, orRestart } from "../../server_restart";

// This view's stylesheet comes with it, on its first use, and the view waits for it so it is never drawn bare.

const COMPARE_PAUSE_MILLISECONDS = 350;
const lastName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

// Keep a folder in sync, as a side sheet: the folder on this computer on one side, the folder in a cloud on the other, the way the files go
// between them, and under that what a sync would copy, replace and delete, read from rclone's trial run each time a choice changes. The sync
// itself is the command, run as a task this sheet watches; afterwards the folders are compared again. `preset` holds what a caller hands over,
// by the command's parameter names.
export async function open({ activity, tools }: AppContext, { preset = {} }: { preset?: Preset } = {}) {
  const node = state.nodes.get(PATH)!;
  const root = typeof preset.root === "string" ? preset.root : "";
  let given = null;
  if (typeof preset.source === "string" || typeof preset.target === "string") {
    try {
      given = await readSides({ source: preset.source ?? "", target: preset.target ?? "", root });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      // Two clouds, two folders of this computer, or a side that cannot be read: the command's own form takes whatever the command takes.
      toast(`${error.message} The command's own form is open instead.`, "info");
      return tools.open(PATH, { preset, plain: true });
    }
  }
  const model = startingModel(preset, given);
  const sheet = openSheet({ label: titleOf(node), wide: true });
  sheet.panel.classList.add("cloud-sync-sheet");
  const body = h("div", { class: "cloud-sync" }, skeleton(3, "row"));
  const runHolder = h("div", { class: "cloud-sync-run-holder" });
  const problem = h("span", { class: "tool-problem", role: "alert" });
  const go = button({ label: "Sync now", glyph: "play", tone: "primary", onclick: () => start().catch((error) => (problem.textContent = error.message)) });
  let clouds: Wire.CloudsState;
  let plan: Wire.Plan | null = null;
  let found: Wire.PathMeasure | null = null;
  let ticket = 0;
  let waiting: AbortController | null = null;
  let running: Awaited<ReturnType<typeof startWatched>> | null = null;
  const isOpen = showRunWhenClosed(sheet, () => running);
  const everyOption = button({ label: "All options", glyph: "sliders", tone: "ghost", title: "The command's own form, with every option it has", onclick: () => (sheet.close(), tools.open(PATH, { preset: presetOf(model, Boolean(plan?.first) || model.anew), plain: true })) });

  const pairs = createPairs({ onPick: usePair });
  const way = createWay({ onWay: (next) => chosen({ way: next, anew: false }), onExact: (exact) => chosen({ exact }) });
  const planView = createPlan({
    onAgain: () => chosen({}), onStop: () => (halt(), planView.idle("The comparison was stopped.", true)),
    onWay: (next) => chosen({ way: next }), onKeeps: (kept) => chosen({ cloudFirst: kept === "cloud" }), onRecord: (anew) => chosen({ anew }),
  });
  let local: ReturnType<typeof createLocalSide>;
  let cloud: ReturnType<typeof createCloudSide>;

  function halt() {
    ticket += 1;
    waiting?.abort();
    waiting = null;
    plan = null;
  }

  function paintFoot() {
    const worth = plan !== null && (plan.first || countsOf(plan).all > 0 || plan.conflict_count > 0);
    go.disabled = !worth || running !== null;
    go.lastElementChild!.textContent = running ? "Syncing" : plan?.first ? "Start two-way sync" : plan && !worth ? "Nothing to sync" : "Sync now";
  }

  // Every change of what is chosen leads here: the sides say what they have to expect, and the folders are compared anew after a short pause,
  // so a run of clicks ends in one comparison. What was compared before is dropped at once: it no longer describes what a sync would do.
  function changed() {
    local.setRole(roleOf(model, "local"));
    cloud.setRole(roleOf(model, "cloud"));
    way.paint(model);
    pairs.paint(model);
    halt();
    problem.textContent = "";
    paintFoot();
    if (running) return;
    const gap = gapOf(model, clouds, found);
    if (gap) return planView.idle(gap);
    planView.busy();
    const mine = ticket;
    setTimeout(() => mine === ticket && compare(mine), COMPARE_PAUSE_MILLISECONDS);
  }

  // A choice the person made, which also puts away how the last run ended.
  function chosen(change: Partial<SyncModel>) {
    Object.assign(model, change);
    if (!running) runHolder.replaceChildren();
    changed();
  }

  async function compare(mine: number) {
    waiting = new AbortController();
    try {
      const read = await readPlan(planRequest(model), waiting.signal);
      if (mine !== ticket) return;
      // The pair has a two-way record with its sides the other way round, so that is the order it is run in.
      if (read.swapped) model.cloudFirst = !model.cloudFirst;
      plan = read.swapped ? turnedPlan(read) : read;
      planView.show(plan, model);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (mine !== ticket) return;
      planView.fail(error, model);
    }
    waiting = null;
    paintFoot();
  }

  function usePair(pair: Pair) {
    Object.assign(model, { way: pair.way, exact: Boolean(pair.exact), cloudFirst: Boolean(pair.cloudFirst), anew: false });
    runHolder.replaceChildren();
    cloud.set(pair.cloud, pair.folder);
    local.set(pair.local);
  }

  function lock(on: boolean) {
    for (const part of [pairs.element, local.element, cloud.element, way.element]) part.inert = on;
    planView.lock(on);
    body.classList.toggle("running", on);
  }

  async function start() {
    if (go.disabled || running || !plan) return;
    const asked = confirmWords(model, plan);
    if (asked && !(await confirmAction(asked))) return;
    if (!isOpen() || running || !plan) return;
    const title = `Sync ${lastName(model.local)} ${model.way === "both" ? "with" : model.way === "up" ? "to" : "from"} ${cloudPlace(model)}`;
    const twoWay = model.way === "both";
    const watched = await startWatched(activity, { title, emoji: node.icon, arguments: runArguments(model, plan.first) });
    running = watched;
    const card = runCard({ title, read: watched.text, onShow: () => sheet.close(), onStop: watched.stop });
    runHolder.replaceChildren(card.element);
    lock(true);
    changed();
    bringIntoView(runHolder);
    const end = await watched.ended;
    running = null;
    card.end();
    if (end.ok) {
      notePair(model);
      local.remember(model.local);
      model.anew = false;
    }
    if (!isOpen()) return;
    lock(false);
    runHolder.replaceChildren(
      outcomeCard({
        end, seconds: card.seconds(), twoWay,
        actions: [button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => (sheet.close(), watched.show()) }), end.ok && button({ label: "Done", small: true, tone: "primary", onclick: () => sheet.close() })],
      }),
    );
    // Both sides are read again, and compared: after a sync that ran through this shows that the folders match, after one that did not,
    // where things stand. Reading the folder on this computer leads to the comparison by itself.
    cloud.refresh();
    local.look();
    bringIntoView(runHolder);
  }

  async function build() {
    body.replaceChildren(...skeleton(3, "row"));
    try {
      clouds = await readClouds();
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      const stale = error instanceof HttpError && error.status === 404 && !error.payload;
      body.replaceChildren(notice({ glyph: "alert", tone: "bad", title: stale ? "Restart the web UI to see this" : "The cloud accounts could not be read", body: stale ? `${olderServer()} Until then the command's own form works.` : error.message, action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: build })) }));
      return;
    }
    local = createLocalSide({
      value: model.local,
      onChange(measure) {
        found = measure;
        const moved = (measure?.path ?? "") !== model.local;
        model.local = measure?.path ?? "";
        if (moved) cloud.suggest();
        if (moved && !running) runHolder.replaceChildren();
        changed();
      },
    });
    cloud = createCloudSide({
      clouds, activity, root, value: { cloud: model.cloud, folder: model.folder }, localPath: () => model.local,
      onRecheck: () => readClouds().then((next) => ((clouds = next), cloud.setClouds(next)), (error) => toast(error.message)),
      onChange: (picked) => chosen({ ...picked, anew: false }),
    });
    Object.assign(model, cloud.read());
    body.replaceChildren(pairs.element, h("div", { class: "cloud-sync-sides" }, local.element, way.flow, cloud.element), way.element, runHolder, planView.element);
    changed();
  }

  sheet.body.append(h("header", { class: "tool-head" }, emojiTile(node.icon || "🔄", node.path, 56), h("div", {}, h("span", { class: "overline", text: "Cloud storage" }), h("h1", { text: titleOf(node) }), h("p", { text: LEDE }))), body);
  sheet.foot.hidden = false;
  sheet.foot.append(agentButton(activity, () => agentPlace(titleOf(node), model)), everyOption, problem, go);
  sheet.panel.addEventListener("keydown", (event) => event.key === "Enter" && (event.metaKey || event.ctrlKey) && go.click());
  sheet.closed.then(() => halt());
  go.disabled = true;
  await build();
}
