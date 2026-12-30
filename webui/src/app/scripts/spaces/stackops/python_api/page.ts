import { type BrowseState, type BrowseModel, type BrowseEntry, buildModel, chartPoints, isNarrowed, visibleRows } from "./model";
import { type Landing, API, AREA, LANDINGS, PACKAGE, TABS, countEntries, entryAddress, kindOf, tabAddress } from "./words";
import type * as Wire from "../../../../../api/contracts";
import { asError, HttpError, request } from "../../../../../scripts/state";
import type { AppContext, Preset } from "../../../context";
import type { Activity } from "../../../activity";
import { h } from "../../../../../scripts/dom";
import { staleKeeper } from "../../../data";
import { button, callout, notice, segmented, skeleton } from "../../../widgets";
import { plural } from "../../../words";
import { createChart } from "../commands/chart";
import { partHead } from "../kit";
import { go } from "../words";
import { createDetail } from "./detail";
import { createExplain } from "./explain";
import { createExports } from "./exports";
import { renderRows } from "./list";
import { createToolbar } from "./toolbar";
import { olderServer } from "../../../server_restart";

const ROW_STEP = 300;

// Python API: what StackOps offers to Python code, module by module, to search and narrow; one entry's import line, signature and place
// beside the list, or the rules the list is chosen by; the graph as a chart; and its exports. A page and not a sheet: some 900 entries.
export function createPythonApiPage({ activity, tools }: { activity: Activity; tools: AppContext["tools"] }) {
  const state: BrowseState = { filters: { terms: [], tops: new Set(), kinds: new Set(), flags: new Set() }, arrangement: "module", opened: new Set(), tab: "browse", picked: "", limit: ROW_STEP };
  let view: Wire.ApiView | null = null;
  let model: BrowseModel | null = null;
  let failure = "";
  let landing: Landing | null = null;
  // Set when another entry was picked: its module is opened and it is brought into view once, and not again on a repaint.
  let reveal = false;
  // What the export cards are made from. They are made again only when one of these changed, so a card keeps what it says of its last try.
  let cardsFor = "";
  const programs = () => view!.programs;
  const isOpen = (module: BrowseEntry) => state.opened.has(module.name);

  const tabs = segmented(TABS, (id) => go(id === "browse" && state.picked ? entryAddress(state.picked) : tabAddress(id)));
  const facts = h("dl", { class: "stackops-explore-facts" });
  const remarks = h("div", { class: "stackops-api-remarks" });
  const toolbar = createToolbar({
    state,
    changed: () => {
      state.limit = ROW_STEP;
      if (model) paintList();
    },
  });
  const list = h("div", { class: "stackops-api-list" }, skeleton(6, "row"));
  const explain = createExplain();
  const detail = createDetail({ fallback: explain.element });
  const browse = h("div", { class: "stackops-api-browse" }, facts, remarks, toolbar.element, h("div", { class: "stackops-api-panes" }, list, detail.element));
  const chart = createChart({ read: () => chartPoints(model!), describe: describePoint, onPick: (name: string) => go(entryAddress(name)) });
  const chartTab = h(
    "div",
    { class: "stackops-api-chart", hidden: true },
    h("p", { class: "stackops-explore-lede" }, h("span", { text: "Every package, module, class and function, sized by how much it holds. Press a block to look inside it, its centre or the bar above to come back out, and an entry to read about it. " }), h("a", { class: "link", href: tabAddress("export"), text: "Save it as a file" })),
    chart.element,
  );
  const exportsTab = createExports({ activity, tools, view: () => view!, model: () => model!, programs, onWritten: () => keeper.load() });
  const problem = h("div", { class: "stackops-api-problem", hidden: true });
  const element = h("div", { class: "stackops-api", hidden: true }, partHead({ title: AREA.title, lede: AREA.blurb }), h("div", { class: "table-bar stackops-explore-tabs" }, tabs.element), problem, browse, chartTab, exportsTab.element);

  function describePoint(name: string) {
    if (!model) return [];
    const entry = model.byName.get(name);
    if (!entry) return [h("h3", { text: "Python API" }), h("p", { text: `${countEntries(model.counts.entries)} in ${plural(model.counts.modules, "module")}.` }), h("p", { class: "dim", text: "Point at a block to read about it here." })];
    return [
      h("span", { class: "overline", text: kindOf(entry).word }),
      h("h3", { text: entry.short }),
      entry.help && h("p", { text: entry.help }),
      h("code", { text: entry.name }),
      entry.children.length > 0 && h("p", { class: "dim", text: `${countEntries(entry.leaves)} inside.` }),
      h("a", { class: "btn small", href: entryAddress(entry.name) }, h("span", { text: "Read about it" })),
    ];
  }

  function paintList() {
    if (!model) return;
    const narrowed = isNarrowed(state.filters);
    const items = visibleRows(model, state.filters, { arrangement: state.arrangement, isOpen });
    const members = items.filter((item) => !item.entry.isModule).length;
    toolbar.paint(model, narrowed || state.arrangement === "name" ? members : model.counts.entries);
    if (items.length === 0) {
      list.replaceChildren(notice({ glyph: "search", title: "Nothing in the list matches", body: "Nothing fits what is typed and the filters that are on. The box beside the list says why a name is not in it.", action: button({ label: "Show everything", small: true, onclick: () => toolbar.reset() }) }));
      return;
    }
    const more = items.length - state.limit;
    list.replaceChildren(
      renderRows(items.slice(0, state.limit), {
        narrowed, term: state.filters.terms[0] ?? "", picked: state.picked, isOpen, flat: state.arrangement === "name",
        onToggle: (module) => {
          if (!state.opened.delete(module.name)) state.opened.add(module.name);
          paintList();
        },
      }),
      ...(more > 0 ? [h("div", { class: "stackops-api-more" }, button({ label: more <= ROW_STEP ? `Show the other ${more.toLocaleString()}` : `Show ${ROW_STEP} more of ${more.toLocaleString()}`, glyph: "down", onclick: () => ((state.limit += ROW_STEP), paintList()) }))] : []),
    );
  }

  function paintFacts() {
    if (!view || !model) return;
    const { counts } = model;
    const fact = (amount: number, label: string, tone: string, note?: string) => h("div", { class: tone, title: note }, h("dt", { text: label }), h("dd", { text: typeof amount === "number" ? amount.toLocaleString() : amount }));
    const behind = view.live && view.shipped ? counts.fresh + view.shipped.gone.length : 0;
    facts.replaceChildren(
      fact(counts.entries, "entries", "", "Classes, functions, methods and constants"),
      fact(counts.modules, "modules", "", "The files they are imported from"),
      fact(counts.kinds.class, "classes", ""),
      fact(counts.kinds.function, "functions", ""),
      fact(counts.kinds.method, "methods", ""),
      fact(counts.kinds.constant, "constants", ""),
      fact(counts.pages, "docs pages", "", "The pages under docs/api that name these modules"),
    );
    const seeMissing = h("button", { class: "link", type: "button", text: "Show them", onclick: () => (toolbar.reset(), toolbar.press("fresh"), paintList()) });
    remarks.replaceChildren(
      ...[
        !view.live &&
          callout({ tone: "", title: "This copy of StackOps is installed as a package", text: "This is the list that was shipped with it. Reading the list afresh from the code and the docs, following the rules for one name, and rewriting the shipped list only work from a source folder." }),
        view.live && view.shipped &&
          behind > 0 &&
          callout({
            tone: "warn", title: "The list shipped with StackOps is behind the code",
            text: `This page reads the code and the docs in ${view.source_folder}. The list inside the package is older. ${countEntries(counts.fresh)} are not in it yet, and ${view.shipped.gone.length.toLocaleString()} names it lists are gone.`,
            extra: h("span", { class: "aside" }, seeMissing, h("a", { class: "link", href: tabAddress("export"), text: "Bring the shipped list up to date", onclick: () => (landing = { tab: "export", part: "shipped" }) })),
          }),
      ].filter((node) => node instanceof HTMLElement),
    );
  }

  function paint() {
    tabs.set(state.tab);
    const ready = model !== null;
    problem.hidden = failure === "";
    for (const [part, id] of [[browse, "browse"], [chartTab, "chart"], [exportsTab.element, "export"]] as const) part.hidden = state.tab !== id || (!ready && failure !== "");
    element.classList.toggle("has-pick", state.tab === "browse" && state.picked !== "");
    if (!model || !view) return;
    if (state.tab === "browse") {
      const entry = model.byName.get(state.picked) ?? null;
      if (reveal && entry && !entry.isModule) state.opened.add(entry.module);
      paintFacts();
      paintList();
      explain.paint(view);
      detail.show(entry, view);
      // Beside the list, the picked row is brought into view. In a window too narrow for both, what is picked takes the list's place, so the top of it is.
      if (reveal) (list.offsetParent ? list.querySelector(".stackops-api-row.picked") : tabs.element)?.scrollIntoView({ block: list.offsetParent ? "nearest" : "start" });
      reveal = false;
    } else if (state.tab === "chart") chart.show(PACKAGE);
    else exportsTab.show();
    if (!landing || landing.tab !== state.tab) return;
    if (landing.part === "search") toolbar.focus();
    else if (landing.part === "explain") explain.focus(landing.name ?? "");
    else if (state.tab === "export") exportsTab.reveal(landing.part);
    landing = null;
  }

  async function load() {
    element.classList.add("loading");
    try {
      const first = model === null;
      view = await request<Wire.ApiView>("GET", API);
      model = buildModel(view);
      failure = "";
      const cards = JSON.stringify([view.live, view.shipped?.missing.length, view.shipped?.gone.length, view.programs]);
      if (cards !== cardsFor) exportsTab.arrive({});
      cardsFor = cards;
      // What was asked for before the list arrived is looked for now that it is here.
      if (!model.byName.has(state.picked)) state.picked = "";
      if (first) reveal = state.picked !== "";
      if (state.tab === "chart") chart.show(PACKAGE, true);
    } catch (cause) {
      const error = asError(cause);
      keeper.spoil();
      // A server started before this view existed has no answer for it, and says so with a 404 that only a restart clears up.
      failure = error instanceof HttpError && error.status === 404 ? olderServer() : error.message;
      const again = button({ label: "Try again", glyph: "refresh", small: true, onclick: () => keeper.load() });
      // A list that was read before stays on the page, under a line that says it is not the latest.
      problem.replaceChildren(
        model
          ? callout({ tone: "warn", title: "The list could not be read again", text: `What is shown is from the reading before. ${failure}`, extra: again })
          : notice({ glyph: "alert", tone: "bad", title: "The Python API list could not be read", body: failure, action: again }),
      );
    }
    element.classList.remove("loading");
    paint();
  }

  const keeper = staleKeeper(element, load);
  return {
    element,
    // A tool that was opened by name: which tab and part it lands on, and what it was opened with.
    arrive(path: string, preset: Preset) {
      landing = { ...LANDINGS[path], name: preset.name };
      if (landing.part === "search" && preset.query) toolbar.setTerm(preset.query);
      if (landing.part === "modules") {
        toolbar.reset();
        state.arrangement = "module";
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
        // Kept as it is asked for until the list arrives, which then says whether there is such an entry.
        state.picked = more[0] ?? "";
        if (model && !model.byName.has(state.picked)) state.picked = "";
        reveal = state.picked !== "" && state.picked !== before;
      }
      paint();
      keeper.ensure();
    },
  };
}
