import { asError } from "../../../../../scripts/state";
import { h } from "../../../../../scripts/dom";
import { SERIES } from "../../../../../scripts/presets";
import { button, notice, segmented, skeleton } from "../../../widgets";
import { choiceBox } from "./export_kit";

const VIEWS = [["sunburst", "Sunburst"], ["treemap", "Treemap"], ["icicle", "Icicle"]] as const;
const LEVELS = [["", "3 levels"], ["2", "2 levels"], ["4", "4 levels"], ["-1", "Every level"]] as const;
const DEFAULT_LEVELS = 3;
const NEUTRAL_FILL = { light: "#c3c2b7", dark: "#52514e" };
const DARK_INK_FILLS = new Set(["#eda100", "#c3c2b7"]);
const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const darkScheme = matchMedia("(prefers-color-scheme: dark)");
type View = typeof VIEWS[number][0];
interface ChartOptions {
  read(): ReturnType<typeof import("./model").chartPoints>;
  describe(id: string): (HTMLElement | false | "")[];
  onPick(id: string): void;
  view?: View;
  onView?(view: View): void;
}
interface Graph extends HTMLDivElement {
  on(event: string, handler: (event: { points: [{ id: string }] }) => void | boolean): void;
}
interface Plotly {
  react(
    plot: HTMLDivElement,
    traces: { type: View; ids: string[]; parents: string[]; labels: string[]; values: number[] }[],
    layout: { margin: Record<"l" | "r" | "t" | "b", number>; paper_bgcolor: string; plot_bgcolor: string },
    options: { displayModeBar: boolean; responsive: boolean },
  ): Promise<Graph>;
  Plots: { resize(plot: HTMLDivElement): void };
}
declare global {
  interface Window { Plotly?: Plotly }
}

let library: Promise<Plotly> | null = null;

// The chart library for the command map. The server fetches it once, on its first use, and keeps it.
function loadLibrary() {
  library ??= new Promise((resolve, reject) => {
    const script = h("script", { src: "/vendor/plotly.min.js" });
    function failed() {
      library = null;
      script.remove();
      reject(new Error("The chart library could not be loaded. The server downloads it once, the first time a chart is drawn, so it needs the internet for that. Check the connection and try again."));
    }
    script.addEventListener("load", () => window.Plotly ? resolve(window.Plotly) : failed());
    script.addEventListener("error", failed);
    document.head.append(script);
  });
  return library;
}

// A graph as the chart its command draws, in the page: a sunburst, a treemap or an icicle, sized by how many entries lie under each block.
// `read()` gives `{ points, legend }`: every point is `{ id, label, parent, value, series, line, text }`, with `series` the place of its
// top-level entry in `legend` (-1 for the root). `describe(id)` gives what the side shows for a block, and `onPick(id)` hears a click on a
// block that has nothing under it. `view` is the chart to start with, and `onView` hears a change of it.
export function createChart({ read, describe, onPick, view = "sunburst", onView }: ChartOptions) {
  let parents: string[] = [];
  let levels = DEFAULT_LEVELS;
  let drawn = "";
  let wired = false;
  const plot = h("div", { class: "stackops-explore-plot" });
  const holder = h("div", { class: "stackops-explore-plot-holder" }, skeleton(1, "card"));
  const side = h("aside", { class: "stackops-explore-chart-side" });
  const legend = h("div", { class: "stackops-explore-legend" });
  const picker = segmented(VIEWS, (value) => {
    view = value;
    onView?.(value);
    draw();
  });
  const depth = choiceBox({ label: "Levels shown", options: LEVELS, onPick: (value) => ((levels = value === "" ? DEFAULT_LEVELS : Number(value)), draw()) });
  const element = h("div", { class: "stackops-explore-chart" }, h("div", { class: "stackops-explore-chart-main" }, h("div", { class: "table-bar" }, picker.element, depth, legend), holder), side);
  const scheme = () => (darkScheme.matches ? "dark" : "light");

  async function draw() {
    const { points, legend: names } = read();
    const colours = getComputedStyle(document.documentElement);
    const token = (name: string) => colours.getPropertyValue(name).trim();
    const fillOf = (series: number) => (series < 0 ? token("--panel-solid") : (SERIES[scheme()][series] ?? NEUTRAL_FILL[scheme()]));
    const fills = points.map((point) => fillOf(point.series));
    picker.set(view);
    legend.replaceChildren(...names.map((name: string, index: number) => h("span", {}, h("i", { style: `background:${fillOf(index)}` }), name)));
    const trace = {
      type: view, ids: points.map((point) => point.id), labels: points.map((point) => point.label), parents: points.map((point) => point.parent), values: points.map((point) => point.value),
      branchvalues: "total", sort: false, maxdepth: levels, customdata: points.map((point) => [point.line, point.text]), textinfo: "label",
      marker: { colors: fills, line: { color: token("--bg"), width: 2 } },
      textfont: { family: FONT, size: 12.5, color: points.map((point, index: number) => (point.series < 0 ? token("--ink") : DARK_INK_FILLS.has(fills[index]) ? "#0b0b0b" : "#ffffff")) },
      hovertemplate: "<b>%{customdata[0]}</b><br>%{customdata[1]}<extra></extra>",
      ...(view === "sunburst" ? { insidetextorientation: "radial", leaf: { opacity: 1 } } : { pathbar: { visible: true, textfont: { family: FONT, size: 12 } } }),
      ...(view === "icicle" ? { leaf: { opacity: 1 }, tiling: { orientation: "h" } } : {}),
    };
    const layout = {
      margin: { l: 8, r: 8, t: 8, b: 8 }, paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)", font: { family: FONT, size: 13, color: token("--ink") },
      uniformtext: { minsize: 10, mode: "hide" }, hoverlabel: { bgcolor: token("--panel-solid"), bordercolor: token("--line-strong"), align: "left", font: { family: FONT, size: 12.5, color: token("--ink") } },
    };
    try {
      const Plotly = await loadLibrary();
      if (!plot.isConnected) holder.replaceChildren(plot);
      const graph = await Plotly.react(plot, [trace], layout, { displayModeBar: false, responsive: true });
      parents = trace.parents;
      drawn = scheme();
      if (wired) return;
      wired = true;
      graph.on("plotly_hover", (event) => show(event.points[0].id));
      for (const name of ["plotly_sunburstclick", "plotly_treemapclick", "plotly_icicleclick"]) {
        graph.on(name, (event) => {
          const { id } = event.points[0];
          show(id);
          // A block with something under it zooms, which is the chart's own doing. One with nothing under it is an entry to open.
          if (parents.includes(id)) return true;
          onPick(id);
          return false;
        });
      }
      new ResizeObserver(() => plot.isConnected && plot.offsetParent && Plotly.Plots.resize(plot)).observe(holder);
    } catch (cause) {
      const error = asError(cause);
      holder.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "The chart could not be drawn", body: error.message, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => draw() }) }));
    }
  }

  function show(id: string) {
    side.replaceChildren(...describe(id).filter((node) => node instanceof HTMLElement));
  }

  darkScheme.addEventListener("change", () => wired && element.isConnected && !element.closest("[hidden]") && draw());
  return {
    element,
    // Drawn on the first visit, and again when the colours of the page or the data changed since.
    show(rootId: string, fresh?: boolean) {
      if (fresh || drawn !== scheme()) draw();
      if (!side.hasChildNodes()) show(rootId);
    },
    setView(value: string) {
      const selected = VIEWS.find(([known]) => known === value)?.[0];
      if (selected && selected !== view) {
        view = selected;
        drawn = "";
      }
    },
  };
}
