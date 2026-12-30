import { type BrowseState, type BrowseEntry, buildModel, chartPoints, isNarrowed, visibleRows } from "./model";
import { type Landing, API, AREA, LANDINGS, PROGRAM, TABS, nodeAddress, tabAddress } from "./words";
import type * as Wire from "../../../../../api/contracts";
import { asError, HttpError, request } from "../../../../../scripts/state";
import type { AppContext, Preset } from "../../../context";
import type { Activity } from "../../../activity";
import { h } from "../../../../../scripts/dom";
import { staleKeeper } from "../../../data";
import { button, callout, notice, segmented } from "../../../widgets";
import { plural } from "../../../words";
import { partHead } from "../kit";
import { go } from "../words";
import { createChart } from "./chart";
import { createDetail } from "./detail";
import { createExports } from "./exports";
import { createToolbar } from "./toolbar";
import { renderRows } from "./tree";
import { olderServer } from "../../../server_restart";

// Every command: the whole command line to search and walk, with one command's line and options beside the list, the tree as a chart, and
// its exports. A page and not a sheet: some 250 commands in a tree four levels deep, each with a card of its own.
export function createCommandsPage({ activity, tools }: { activity: Activity; tools: AppContext["tools"] }) {
  const state: BrowseState = { filters: { terms: [], tops: new Set(), flags: new Set() }, arrangement: "tree", level: 1, toggled: new Map(), tab: "browse", picked: "" };
  let view: Wire.CommandsView | null = null;
  let failure = "";
  let model = buildModel(null);
  let landing: Landing | null = null;
  // Set when another row was picked: it is brought into view once, and not again on a repaint.
  let reveal = false;
  // Until the server has said what this machine has, nothing is held back for want of a program: the run itself would say so.
  const programs = () => view?.programs ?? { uv: true, dot: true, uv_path: "", uv_installer: "" };
  // A collection is open when its level is above the one the tree is open to, unless the person opened or closed it by hand.
  const isOpen = (row: BrowseEntry) => state.toggled.get(row.path) ?? row.depth < state.level;

  const tabs = segmented(TABS, (id) => go(id === "browse" && state.picked ? nodeAddress(state.picked) : tabAddress(id)));
  const facts = h("dl", { class: "stackops-explore-facts" });
  const remarks = h("div", { class: "stackops-commands-remarks" });
  const toolbar = createToolbar({ state, changed: () => paintList() });
  const list = h("div", { class: "stackops-commands-list" });
  const detail = createDetail({ tools, activity });
  const browse = h("div", { class: "stackops-commands-browse" }, facts, remarks, toolbar.element, h("div", { class: "stackops-commands-panes" }, list, detail.element));
  const chart = createChart({ read: () => chartPoints(model, PROGRAM), describe: describePoint, onPick: (path: string) => go(nodeAddress(path)) });
  const chartTab = h(
    "div",
    { class: "stackops-commands-chart", hidden: true },
    h("p", { class: "stackops-explore-lede" }, h("span", { text: "Every collection and command, sized by how many commands it holds. Press a collection to look inside it, its centre or the bar above to come back out, and a command to read about it. " }), h("a", { class: "link", href: tabAddress("export"), text: "Save it as a file" })),
    chart.element,
  );
  const exportsTab = createExports({ activity, tools, model: () => model, programs });
  const element = h(
    "div",
    { class: "stackops-commands", hidden: true },
    partHead({ title: AREA.title, lede: AREA.blurb }),
    h("div", { class: "table-bar stackops-explore-tabs" }, tabs.element),
    browse,
    chartTab,
    exportsTab.element,
  );

  function describePoint(id: string) {
    const row = model.byPath.get(id);
    if (!row) return [h("h3", { text: "Every command" }), h("p", { text: `${plural(model.totals.commands, "command")} in ${plural(model.totals.collections, "collection")}.` }), h("p", { class: "dim", text: "Point at a block to read about it here." })];
    return [
      h("span", { class: "stackops-explore-glyph", text: row.node.icon || (row.isCommand ? "▫️" : "🗂️") }),
      h("h3", { text: row.title }),
      h("p", { text: row.blurb }),
      h("code", { text: `${PROGRAM} ${row.path}` }),
      !row.isCommand && h("p", { class: "dim", text: `${plural(row.commands, "command")} inside.` }),
      h("a", { class: "btn small", href: nodeAddress(row.path) }, h("span", { text: "Read about it" })),
    ];
  }

  function paintList() {
    const narrowed = isNarrowed(state.filters);
    const items = visibleRows(model, state.filters, { arrangement: state.arrangement, isOpen });
    toolbar.paint(model, narrowed || state.arrangement !== "tree" ? items.filter((item) => item.row.isCommand && !item.held).length : model.totals.commands);
    if (items.length === 0) {
      list.replaceChildren(notice({ glyph: "search", title: "No command matches", body: "Nothing fits what is typed and the filters that are on.", action: button({ label: "Show everything", small: true, onclick: () => toolbar.reset() }) }));
      return;
    }
    list.replaceChildren(
      renderRows(items, {
        tree: state.arrangement === "tree", narrowed, term: state.filters.terms[0] ?? "", picked: state.picked, isOpen, arrangement: state.arrangement,
        onToggle: (row) => {
          state.toggled.set(row.path, !isOpen(row));
          paintList();
        },
      }),
    );
  }

  function paintFacts() {
    const { totals } = model;
    const fact = (amount: number | string, label: string, note: string) => h("div", { title: note }, h("dt", { text: label }), h("dd", { text: typeof amount === "number" ? amount.toLocaleString() : amount }));
    facts.replaceChildren(
      fact(totals.commands, "commands", "Every command of the command line"),
      fact(totals.collections, "collections", "The groups the commands are kept in, at every level"),
      fact(view ? totals.options : "—", "options", view ? `About ${Math.round(totals.options / totals.commands)} a command` : failure ? "They could not be read" : "They are being read"),
      fact(totals.onPages, "shown on a page", `The other ${totals.commands - totals.onPages} are only in the Toolbox`),
      fact(view ? totals.plain : "—", "run without input", "Nothing has to be typed for them"),
    );
    remarks.replaceChildren(
      ...[
        failure && callout({ tone: "warn", title: "The options could not be read", text: `The list is complete, but the search only covers names and descriptions until they are. ${failure}`, extra: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => keeper.load() }) }),
        view && totals.absent > 0 && callout({ tone: "", title: "This copy of StackOps is installed as a package", text: `${plural(totals.absent, "command")} of the list are only there when StackOps runs from its source folder. They are marked, and typing one here gives an error.` }),
      ].filter((node) => node instanceof HTMLElement),
    );
  }

  function paint() {
    tabs.set(state.tab);
    element.classList.toggle("has-pick", state.tab === "browse" && state.picked !== "");
    browse.hidden = state.tab !== "browse";
    chartTab.hidden = state.tab !== "chart";
    exportsTab.element.hidden = state.tab !== "export";
    if (state.tab === "browse") {
      paintFacts();
      paintList();
      detail.show(model.byPath.get(state.picked) ?? null, model, view?.source_folder ?? null);
      // Beside the list, the picked row is brought into view. In a window too narrow for both, what is picked takes the list's place, so the top of it is.
      if (reveal) (list.offsetParent ? list.querySelector(".stackops-commands-row.picked") : tabs.element)?.scrollIntoView({ block: list.offsetParent ? "nearest" : "start" });
      reveal = false;
    } else if (state.tab === "chart") chart.show(PROGRAM);
    else exportsTab.show();
    if (!landing || landing.tab !== state.tab) return;
    if (landing.part === "search") toolbar.focus();
    else if (state.tab === "export") exportsTab.reveal(landing.part);
    landing = null;
  }

  async function load() {
    const before = JSON.stringify(programs());
    try {
      view = await request<Wire.CommandsView>("GET", API);
      failure = "";
    } catch (cause) {
      const error = asError(cause);
      keeper.spoil();
      // What was read before stays: it changes only when StackOps does. A server started before this view existed has no answer for it, and
      // says so with a 404 that only a restart clears up.
      if (view === null) failure = error instanceof HttpError && error.status === 404 ? olderServer() : error.message;
    }
    model = buildModel(view);
    if (JSON.stringify(programs()) !== before) exportsTab.arrive({});
    if (state.tab === "chart") chart.show(PROGRAM, true);
    paint();
  }

  const keeper = staleKeeper(element, load);
  return {
    element,
    // A tool that was opened by name: which tab and part it lands on, and what it was opened with.
    arrive(path: string, preset: Preset) {
      landing = { ...LANDINGS[path] };
      if (landing.part === "search" && preset.query) toolbar.setTerm(preset.query);
      if (landing.part === "tree") {
        toolbar.reset();
        state.arrangement = "tree";
      }
      if (landing.tab === "export") exportsTab.arrive(preset);
      if (landing.tab === "chart" && preset.view) chart.setView(preset.view);
      go(tabAddress(landing.tab));
    },
    show(rest: string[]) {
      const [first, ...more] = rest;
      state.tab = TABS.find(([id]) => id === first)?.[0] ?? "browse";
      if (state.tab === "browse") {
        const before = state.picked;
        state.picked = model.byPath.has(more.join(" ")) ? more.join(" ") : "";
        reveal = state.picked !== "" && state.picked !== before;
        // What is picked has to be in the tree to be seen there, so the collections above it are opened. A collection that is picked opens too.
        const row = model.byPath.get(state.picked);
        if (reveal && row && !row.isCommand) state.toggled.set(row.path, true);
        for (let above = row?.parent; above; above = above.parent) state.toggled.set(above.path, true);
      }
      paint();
      keeper.ensure();
    },
  };
}
