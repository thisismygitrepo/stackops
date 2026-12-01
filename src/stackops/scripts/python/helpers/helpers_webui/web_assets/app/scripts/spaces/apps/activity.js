import { h } from "/assets/scripts/dom.js";
import { request } from "/assets/scripts/state.js";
import { staleKeeper } from "../../data.js";
import { recall, remember } from "../../memory.js";
import { editButton } from "../../space_kit.js";
import { button, notice, skeleton } from "../../widgets.js";
import { createChart } from "./activity_chart.js";
import { createDates } from "./activity_dates.js";
import { createList } from "./activity_list.js";
import { catalogCounts, longestQuiet, narrow, prepare, sortRows } from "./activity_model.js";
import { createToolbar } from "./activity_toolbar.js";
import { ACTIVITY_HASH, ADDRESS, CATALOG_CHOICES, MY_CATALOG, MY_CATALOG_HASH, REFRESH_PATH, REPORT_PATH, SORTS, catalogOf } from "./activity_words.js";

// The stylesheet comes with the view, on its first visit, the way its script does. The view waits for it, so it is never drawn bare.
const STYLES = "/assets/app/styles/app_activity.css";
if (!document.querySelector(`link[href="${STYLES}"]`)) await new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));

const MEMORY_ID = "apps activity";
let part = null;
let arrival = null;

// Two commands lead here, and `tool` says which (feature_lists/apps.js): "report" is the list, "refresh" is the button that reads the dates
// again. The view works on the two catalogs every command reads. A command that was pointed at another file opens as its own form.
export function open(context, { preset = {}, tool }) {
  if (preset.path || preset.report_path) return context.tools.open(tool === "refresh" ? REFRESH_PATH : REPORT_PATH, { plain: true, preset });
  if (part) part.adopt({ preset, tool });
  else arrival = { preset, tool };
  location.hash = ACTIVITY_HASH;
}

export function createPart(context) {
  part ??= createActivity(context);
  if (arrival) part.adopt(arrival);
  arrival = null;
  return part;
}

// Apps › Project activity, at #/apps/activity: every app in the catalogs whose project is on GitHub, with the date of its last commit.
// It is the third section of Apps and not a page of its own: Browse, Updates and this are three ways to look at one catalog, and the
// switch between them is already at the top of the page. `openApp` is the Apps page's own way to show one app.
function createActivity({ activity, tools, openApp }) {
  const kept = recall(MEMORY_ID);
  const filters = { catalog: CATALOG_CHOICES.includes(kept.get("catalog")) ? kept.get("catalog") : "both", term: "", flags: new Set(), bands: new Set() };
  const sort = { by: SORTS.some(([id]) => id === kept.get("sort")) ? kept.get("sort") : "oldest" };
  let model = null;
  let failure = "";
  let ticket = 0;
  // Set by whoever came for the refresh: the catalog whose button gets the keyboard once the catalogs are read.
  let pointAt = null;

  const dates = createDates({ activity, tools, reload: () => load() });
  const chart = createChart({ bands: filters.bands, onChange: changed });
  const toolbar = createToolbar({ filters, sort, onChange: changed });
  const list = createList({ onOpen: (project) => openApp(project.name) });
  const problem = h("div", { class: "apps-activity-problem" });
  const waiting = h("div", { class: "apps-activity-waiting" }, skeleton(6, "row"));
  const panel = h(
    "section",
    { class: "panel apps-activity-panel" },
    h(
      "header",
      { class: "panel-head" },
      h("h2", { text: "Last commit of each project" }),
      h("span", { class: "spacer" }),
      button({ label: "All options", glyph: "sliders", small: true, title: "The report command's own form: the same list as a table, from another catalog file if you like", onclick: () => tools.open(REPORT_PATH, { plain: true }) }),
    ),
    h("div", { class: "panel-body" }, toolbar.scope, chart.element, toolbar.order, list.element),
  );
  const body = h("div", { class: "apps-activity-body", hidden: true }, dates.element, panel);
  const element = h("div", { class: "apps-activity" }, problem, waiting, body);

  function changed() {
    remember(MEMORY_ID, new Map([["catalog", filters.catalog], ["sort", sort.by]]));
    paintList();
  }

  // Why the list is empty: the person's own catalog has nothing to show, or the search and the filters left nothing.
  function nothing(counts) {
    const mine = model.catalogs.user;
    if (filters.catalog !== "user" || counts.user > 0) {
      return notice({ glyph: "search", title: "No app matches", body: "Nothing fits what is typed and the filters that are on.", action: button({ label: "Clear filters", small: true, onclick: () => toolbar.reset() }) });
    }
    if (!mine.exists) {
      return notice({ glyph: "cube", title: "You have no catalog of your own yet", body: "Add your own apps to a catalog file, and the ones on GitHub are listed here.", action: h("a", { class: "btn small", href: MY_CATALOG_HASH }, h("span", { text: "Set one up" })) });
    }
    if (mine.problem) return notice({ glyph: "alert", tone: "bad", title: "Your catalog didn't load", body: mine.problem, action: editButton(activity, MY_CATALOG, { label: "Edit my catalog", small: true }) });
    if (mine.entries === 0) return notice({ glyph: "cube", title: "Your catalog is empty", body: "Add an app to it. If its project is on GitHub, it is listed here.", action: editButton(activity, MY_CATALOG, { label: "Edit my catalog", small: true }) });
    return notice({ glyph: "cube", title: "Nothing in your catalog is on GitHub", body: "Only an app whose project is on GitHub has a last-commit date." });
  }

  // What follows the search, the filters and the order. The dates block is not drawn again here, so a button in it keeps the keyboard.
  function paintList() {
    if (!model) return;
    const counts = catalogCounts(model.projects);
    const result = narrow(model.projects, filters);
    toolbar.paint({ catalogCounts: counts, flagCounts: result.flagCounts, shown: result.rows.length });
    // A catalog with nothing to list has nothing to split or to put in order either.
    chart.element.hidden = toolbar.order.hidden = counts[filters.catalog] === 0;
    chart.paint(result.bandCounts);
    list.render(sortRows(result.rows, sort.by), longestQuiet(model.projects, filters.catalog), () => nothing(counts));
  }

  function paint() {
    waiting.hidden = model !== null || failure !== "";
    body.hidden = model === null;
    problem.replaceChildren(
      ...(failure ? [notice({ glyph: "alert", tone: "bad", title: "The catalogs could not be read", body: failure, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => load() }) })] : []),
    );
    dates.paint(model);
    paintList();
  }

  // Resolves to what was read, or to nothing when the reading failed. A list that was on screen stays under the notice of a failed reading.
  async function load() {
    const mine = (ticket += 1);
    let read = null;
    try {
      read = prepare(await request("GET", ADDRESS), Date.now());
    } catch (error) {
      if (mine !== ticket) return null;
      // A page that is newer than the server it talks to: the script is served as it is on disk, and the server knows what it knew at its start.
      failure = error.status === 404 ? "The StackOps server that is running is older than this page. Restart the web UI, then open this page again." : error.message;
      keeper.spoil();
      paint();
      return null;
    }
    if (mine !== ticket) return read;
    model = read;
    failure = "";
    paint();
    return read;
  }

  // Every visit reads the catalogs again: they change outside this app, and the reading is quick.
  async function show() {
    await keeper.load();
    if (pointAt === null || !model) return;
    dates.point(pointAt.catalog);
    pointAt = null;
  }

  // What another view opened this one with, by the commands' parameter names: which catalog, and newest first for the list.
  function adopt({ preset, tool }) {
    const catalog = catalogOf(preset.source);
    if (tool === "refresh") pointAt = { catalog };
    else {
      if (catalog) filters.catalog = catalog;
      if (preset.reverse === true || preset.reverse === "true") sort.by = "newest";
      changed();
    }
    // The address does not change for someone who is already here, so the view shows itself again.
    if (element.isConnected && !element.closest("[hidden]")) show();
  }

  const keeper = staleKeeper(element, load);
  return { element, show, adopt };
}
