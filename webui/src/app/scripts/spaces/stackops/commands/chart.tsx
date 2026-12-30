import { useEffect, useEffectEvent, useState, useRef, type ReactNode } from "react";
import { Segments } from "../../../controls";
import { asError } from "../../../../../scripts/state";
import { SERIES } from "../../../../../scripts/presets";
import { button, notice, skeleton } from "../../../widgets";
import { choiceBox } from "./export_kit";

const VIEWS = [
  ["sunburst", "Sunburst"],
  ["treemap", "Treemap"],
  ["icicle", "Icicle"],
] as const;
const LEVELS = [
  ["", "3 levels"],
  ["2", "2 levels"],
  ["4", "4 levels"],
  ["-1", "Every level"],
] as const;
const DEFAULT_LEVELS = 3;
const NEUTRAL_FILL = { light: "#c3c2b7", dark: "#52514e" };
const DARK_INK_FILLS = new Set(["#eda100", "#c3c2b7"]);
const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const darkScheme = matchMedia("(prefers-color-scheme: dark)");
type View = (typeof VIEWS)[number][0];
interface ChartOptions {
  data: ReturnType<typeof import("./model").chartPoints>;
  describe(id: string): ReactNode;
  onPick(id: string): void;
  initial?: string;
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
  purge(plot: HTMLDivElement): void;
  Plots: { resize(plot: HTMLDivElement): void };
}
declare global {
  interface Window {
    Plotly?: Plotly;
  }
}

let library: Promise<Plotly> | null = null;

// The chart library for the command map. The server fetches it once, on its first use, and keeps it.
function loadLibrary() {
  library ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/vendor/plotly.min.js";
    function failed() {
      library = null;
      script.remove();
      reject(
        new Error(
          "The chart library could not be loaded. The server downloads it once, the first time a chart is drawn, so it needs the internet for that. Check the connection and try again.",
        ),
      );
    }
    script.addEventListener("load", () => (window.Plotly ? resolve(window.Plotly) : failed()));
    script.addEventListener("error", failed);
    document.head.append(script);
  });
  return library;
}

// A graph as the chart its command draws, in the page: a sunburst, a treemap or an icicle, sized by how many entries lie under each block.
// `read()` gives `{ points, legend }`: every point is `{ id, label, parent, value, series, line, text }`, with `series` the place of its
// top-level entry in `legend` (-1 for the root). `describe(id)` gives what the side shows for a block, and `onPick(id)` hears a click on a
// block that has nothing under it. `view` is the chart to start with, and `onView` hears a change of it.

export function Chart({ data, describe, onPick, initial }: ChartOptions) {
  const [view, setView] = useState<View>(() => VIEWS.find(([known]) => known === initial)?.[0] ?? "sunburst");
  const [depth, setDepth] = useState("");
  const [hover, setHover] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [dark, setDark] = useState(darkScheme.matches);
  const container = useRef<HTMLDivElement>(null);
  const pick = useEffectEvent(onPick);
  const scheme = () => (dark ? "dark" : "light");
  useEffect(() => {
    const change = () => setDark(darkScheme.matches);
    darkScheme.addEventListener("change", change);
    return () => darkScheme.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    const plot = container.current!;
    let current = true;
    let observer: ResizeObserver | undefined;
    let library: Plotly | undefined;
    const levels = depth ? Number(depth) : DEFAULT_LEVELS;
    const { points } = data;
    const colours = getComputedStyle(document.documentElement);
    const token = (name: string) => colours.getPropertyValue(name).trim();
    const fillOf = (series: number) => (series < 0 ? token("--panel-solid") : (SERIES[scheme()][series] ?? NEUTRAL_FILL[scheme()]));
    const fills = points.map(point => fillOf(point.series));

    const trace = {
      type: view,
      ids: points.map(point => point.id),
      labels: points.map(point => point.label),
      parents: points.map(point => point.parent),
      values: points.map(point => point.value),
      branchvalues: "total",
      sort: false,
      maxdepth: levels,
      customdata: points.map(point => [point.line, point.text]),
      textinfo: "label",
      marker: { colors: fills, line: { color: token("--bg"), width: 2 } },
      textfont: {
        family: FONT,
        size: 12.5,
        color: points.map((point, index: number) => (point.series < 0 ? token("--ink") : DARK_INK_FILLS.has(fills[index]) ? "#0b0b0b" : "#ffffff")),
      },
      hovertemplate: "<b>%{customdata[0]}</b><br>%{customdata[1]}<extra></extra>",
      ...(view === "sunburst"
        ? { insidetextorientation: "radial", leaf: { opacity: 1 } }
        : { pathbar: { visible: true, textfont: { family: FONT, size: 12 } } }),
      ...(view === "icicle" ? { leaf: { opacity: 1 }, tiling: { orientation: "h" } } : {}),
    };
    const layout = {
      margin: { l: 8, r: 8, t: 8, b: 8 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: { family: FONT, size: 13, color: token("--ink") },
      uniformtext: { minsize: 10, mode: "hide" },
      hoverlabel: {
        bgcolor: token("--panel-solid"),
        bordercolor: token("--line-strong"),
        align: "left",
        font: { family: FONT, size: 12.5, color: token("--ink") },
      },
    };

    async function draw() {
      try {
        const plotly = await loadLibrary();
        if (!current) return;
        library = plotly;
        const graph = await plotly.react(plot, [trace], layout, { displayModeBar: false, responsive: false });
        if (!current) return;
        setLoading(false);
        const parents = new Set(trace.parents);
        graph.on("plotly_hover", event => setHover(event.points[0].id));
        for (const name of ["plotly_sunburstclick", "plotly_treemapclick", "plotly_icicleclick"])
          graph.on(name, event => {
            const { id } = event.points[0];
            setHover(id);
            if (parents.has(id)) return true;
            pick(id);
            return false;
          });
        observer = new ResizeObserver(() => {
          if (current && plot.offsetParent) plotly.Plots.resize(plot);
        });
        observer.observe(plot.parentElement!);
      } catch (cause) {
        if (current) {
          setLoading(false);
          setError(asError(cause).message);
        }
      }
    }
    setError("");
    void draw();
    return () => {
      current = false;
      observer?.disconnect();
      library?.purge(plot);
    };
  }, [data, depth, view, dark, retry]);
  return (
    <div className="stackops-explore-chart">
      <div className="stackops-explore-chart-main">
        <div className="table-bar">
          <Segments options={VIEWS} chosen={view} onPick={setView} />
          {choiceBox({ label: "Levels shown", options: LEVELS, value: depth, onPick: setDepth })}
          <div className="stackops-explore-legend">
            {data.legend.map((name, index) => (
              <span key={name}>
                <i style={{ background: SERIES[scheme()][index] ?? NEUTRAL_FILL[scheme()] }} />
                {name}
              </span>
            ))}
          </div>
        </div>
        <div className="stackops-explore-plot-holder" style={{ position: "relative" }}>
          {loading && <div style={{ position: "absolute", inset: 0 }}>{skeleton(1, "card")}</div>}
          {error &&
            notice({
              glyph: "alert",
              tone: "bad",
              title: "The chart could not be drawn",
              body: error,
              action: button({
                label: "Try again",
                glyph: "refresh",
                small: true,
                onclick: () => {
                  setLoading(true);
                  setRetry(n => n + 1);
                },
              }),
            })}
          <div className="stackops-explore-plot" ref={container} hidden={!!error} />
        </div>
      </div>
      <aside className="stackops-explore-chart-side">{describe(hover || data.points[0].id)}</aside>
    </div>
  );
}
