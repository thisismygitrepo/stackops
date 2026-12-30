import { type ProcessNode, type ProcessModel, type ProcessFilters, type Sort, type RowItem, type ProcessPage, ancestors, buildModel, isNarrowed, listRows, tally, treeRows } from "./model";
import type { AppContext, Preset } from "../../../context";
import { watchWhileVisible } from "../../../data";
import { h, toast } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { recall, remember } from "../../../memory";
import { replay } from "../../../motion";
import { button, notice, skeleton } from "../../../widgets";
import { readProcesses } from "./api";
import { confirmStop } from "./confirm";
import { openDetail } from "./detail";
import { createHead } from "./head";
import { createOutcome, createTray } from "./outcome";
import { createProblem } from "./problem";
import { carryOut } from "./stopping";
import { createSummary } from "./summary";
import { COLUMNS, createTable } from "./table";
import { createToolbar } from "./toolbar";
import { REFRESH_MILLISECONDS, TOOL_PATH, givenFilters } from "./words";

const MEMORY_ID = "machine processes";
const ROW_STEP = 100;
// The first reading has no CPU figures: they are what a process did since the reading before. So a second one follows this soon.
const SECOND_READING_MILLISECONDS = 1200;
const HEARTBEAT_MILLISECONDS = 500;
// A reading costs the server more the more processes there are. The next one waits this many times as long as the last one took, so
// following the machine never takes more than a few percent of one processor core, and at most this long.
const REST_FACTOR = 25;
const SLOWEST_MILLISECONDS = 12000;

// Processes: every process on arrival, read again every few seconds, narrowed and sorted in the page, and stopped behind a confirmation.
export function createProcessesPage({ activity, tools }: AppContext) {
  const kept = recall(MEMORY_ID);
  const filters: ProcessFilters = { scope: kept.get("scope") === "mine" ? "mine" : "all", term: "", flags: new Set(), status: "", given: [] };
  const sort: Sort = { column: COLUMNS.find((column) => column.id === kept.get("column"))?.id ?? "memory", descending: kept.get("descending") !== "no" };
  const view: { mode: "tree" | "list" } = { mode: kept.get("mode") === "tree" ? "tree" : "list" };
  // Branches the person opened, and the ones they closed while the list was narrowed and every branch was open.
  const open = new Set<string>();
  const closed = new Set<string>();
  const picked = new Set<string>();
  const watchers = new Set<() => void>();
  const state: { model: ProcessModel | null; rows: RowItem[]; scales: { cpu: number; memory: number }; limit: number; paused: boolean; loading: boolean; stopping: boolean; ended: boolean; failure: Error | null; asked: number; every: number } = { model: null, rows: [], scales: { cpu: 100, memory: 1 }, limit: ROW_STEP, paused: false, loading: false, stopping: false, ended: false, failure: null, asked: 0, every: REFRESH_MILLISECONDS };

  const keep = () => remember(MEMORY_ID, new Map([["scope", filters.scope], ["mode", view.mode], ["column", sort.column], ["descending", sort.descending ? "yes" : "no"]]));
  const chosen = () => [...picked].map((key) => state.model?.byKey.get(key)).filter((item) => item !== undefined);
  const paintTray = () => tray.paint({ processes: state.model ? chosen() : [], busy: state.stopping });
  const paintHead = () => head.paint({ paused: state.paused, failing: state.failure !== null, ended: state.ended, readAt: state.model?.taken_at ?? 0, loading: state.loading });

  function changed() {
    state.limit = ROW_STEP;
    closed.clear();
    keep();
    paint();
  }

  function pick(processes: ProcessNode[], on: boolean) {
    for (const process of processes) {
      if (on && process.lock === "") picked.add(process.key);
      else picked.delete(process.key);
    }
    table.syncPicks();
    paintTray();
    replay(tray.element, "bump");
  }

  const page: ProcessPage = {
    model: () => state.model!,
    scale: () => state.scales,
    watch(listener) {
      watchers.add(listener);
      return () => watchers.delete(listener);
    },
    stop,
    reveal,
  };
  const head = createHead({
    activity,
    tools,
    onRefresh: () => load(true),
    onToggle() {
      state.paused = !state.paused;
      if (state.paused) paint();
      else load(true);
    },
  });
  const summary = createSummary({
    onReveal: (process) => reveal(process.key),
    onFilter({ scope, flags, status }) {
      Object.assign(filters, { scope, term: "", status, given: [] });
      filters.flags.clear();
      for (const flag of flags) filters.flags.add(flag);
      changed();
      toolbar.element.scrollIntoView({ block: "start", behavior: "smooth" });
    },
  });
  const toolbar = createToolbar({ filters, view, onChange: changed });
  const outcome = createOutcome({ onForce: (keys) => stop(keys.map((key) => state.model?.byKey.get(key)).filter((item) => item !== undefined), true), onChange: () => paint() });
  const tray = createTray({ onClear: () => pick(chosen(), false), onStop: (force) => stop(chosen(), force) });
  const table = createTable({
    picked, sort,
    tree: () => view.mode === "tree",
    scale: () => state.scales,
    now: () => state.model!.taken_at,
    noteOf: outcome.noteOf,
    onPick: (process, on) => pick([process], on),
    onPickMany: pick,
    onOpen: (process) => openDetail({ activity, process, page }),
    onStop: (process) => stop([process], false),
    onSort(column, biggestFirst) {
      if (sort.column === column) sort.descending = !sort.descending;
      else Object.assign(sort, { column, descending: biggestFirst });
      changed();
    },
    onMore() {
      state.limit += ROW_STEP;
      paint();
    },
    onTwist({ key }) {
      const turned = isNarrowed(filters) ? closed : open;
      if (turned.has(key)) turned.delete(key);
      else turned.add(key);
      paint();
    },
  });
  const problem = createProblem({ tools, onRetry: () => load(true) });
  const waiting = h("div", { class: "procs-waiting" }, skeleton(8, "row"));
  const empty = h("div", { class: "procs-empty" });
  const element = h("div", { class: "procs" }, head.element, problem.element, waiting, summary.element, outcome.element, toolbar.element, table.element, empty, tray.element);

  function paint() {
    const { model } = state;
    paintHead();
    problem.paint({ listed: model !== null, failure: state.failure, ended: state.ended });
    waiting.hidden = model !== null || state.failure !== null;
    for (const part of [summary.element, toolbar.element, table.element, empty]) part.hidden = model === null;
    paintTray();
    if (!model) return;
    const grouped = view.mode === "tree";
    // The bars are measured against the largest amount on the page: the largest group in the tree, the largest process in the list.
    let cpu = 100;
    let memory = 1;
    for (const process of grouped ? model.roots : model.processes) {
      cpu = Math.max(cpu, (grouped ? process.groupCpu : process.cpu) ?? 0);
      memory = Math.max(memory, (grouped ? process.groupMemory : process.memory) ?? 0);
    }
    state.scales = { cpu, memory };
    summary.paint(model);
    const result = grouped ? treeRows(model, filters, sort, open, closed) : listRows(model, filters, sort);
    state.rows = result.rows;
    toolbar.paint(tally(model, filters.scope), result.matched);
    table.render(result.rows.slice(0, state.limit), result.rows.length, ROW_STEP);
    table.element.hidden = result.rows.length === 0;
    empty.hidden = result.rows.length > 0;
    if (result.rows.length === 0 && !empty.hasChildNodes()) empty.append(notice({ glyph: "search", title: "Nothing matches", body: "No process fits these filters.", action: button({ label: "Clear filters", small: true, onclick: () => toolbar.reset() }) }));
  }

  async function load(fresh = false) {
    if (state.loading || state.ended) return;
    state.loading = true;
    state.asked = Date.now();
    paintHead();
    try {
      state.model = buildModel(await readProcesses(fresh));
      state.failure = null;
      state.every = Math.min(SLOWEST_MILLISECONDS, Math.max(REFRESH_MILLISECONDS, (Date.now() - state.asked) * REST_FACTOR));
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      state.failure = error;
    }
    state.loading = false;
    if (state.model) {
      for (const key of [...picked]) if ((state.model.byKey.get(key)?.lock ?? "gone") !== "") picked.delete(key);
      outcome.follow(state.model);
    }
    paint();
    for (const watcher of watchers) watcher();
    if (!state.failure && state.model?.machine.cpu === null) setTimeout(() => !state.paused && onScreen() && load(), SECOND_READING_MILLISECONDS);
  }

  async function stop(processes: ProcessNode[], force: boolean) {
    if (state.stopping || state.ended || processes.length === 0) return;
    const ask = agentButton(
      activity,
      { title: "Stop processes", commands: [TOOL_PATH], notes: [`About to be stopped${force ? " by force" : ""}: ${processes.map((item) => `${item.name} (process ID ${item.pid})`).join(", ")}.`], ideas: ["Is it safe to stop these?"] },
      { small: true },
    );
    const answer = await confirmStop({ processes, force, ask });
    if (!answer) return;
    state.stopping = true;
    paintTray();
    try {
      const done = await carryOut(answer);
      // One that did not quit when asked stays selected, so forcing it is one press away.
      for (const entry of done.entries) if (entry.outcome !== "still_running") picked.delete(entry.key);
      if (done.entries.length > 0) outcome.show({ force: answer.force, entries: done.entries });
      state.ended = done.ended;
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    }
    state.stopping = false;
    if (state.ended) paint();
    else await load(true);
    outcome.element.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  // Shows one process in the tree with nothing in its way: its owner, the filters, a closed branch above it or the length of the list.
  function reveal(key: string) {
    const process = state.model?.byKey.get(key);
    if (!process) return toast("That process has ended.", "info");
    Object.assign(filters, { scope: process.mine ? filters.scope : "all", term: "", status: "", given: [] });
    filters.flags.clear();
    view.mode = "tree";
    for (const above of ancestors(process)) open.add(above.key);
    if (process.children.length > 0) open.add(process.key);
    changed();
    const index = state.rows.findIndex((item) => item.process === process);
    if (index >= state.limit) {
      state.limit = index + ROW_STEP;
      paint();
    }
    const line = table.lineOf(key);
    if (!line) return;
    line.scrollIntoView({ block: "center", behavior: "smooth" });
    replay(line, "procs-flash");
  }

  // Filters another view opened the page with, by the command's parameter names. A state has a chip of its own in the toolbar; the rest get one each.
  function applyPreset(preset: Preset) {
    const given = givenFilters(preset);
    if (given.length === 0) return;
    Object.assign(filters, { scope: "all", term: "", status: given.some((item) => item.name === "status") ? String(preset.status).trim() : "", given: given.filter((item) => item.name !== "status") });
    filters.flags.clear();
    changed();
  }

  const onScreen = () => element.isConnected && !element.closest("[hidden]") && document.visibilityState === "visible";
  watchWhileVisible(element, () => !state.paused && onScreen() && Date.now() - state.asked >= state.every && load(), HEARTBEAT_MILLISECONDS);
  paint();
  return { element, applyPreset, show: () => !state.paused && Date.now() - state.asked >= SECOND_READING_MILLISECONDS && load() };
}
