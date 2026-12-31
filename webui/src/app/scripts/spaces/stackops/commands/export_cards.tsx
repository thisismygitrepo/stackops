import { useState } from "react";
import { asError } from "../../../../../scripts/state";
import {
  type ExportAccess,
  choiceBox,
  commandChip,
  confirmReplace,
  depthBox,
  ExportCard,
  segmentField,
  useOutcome,
  switchRow,
  uvMissing,
} from "./export_kit";
import type { AppContext, Preset } from "../../../context";
import { capture } from "../../../data";
import { button, copyText, pathChip } from "../../../widgets";
import { plural } from "../../../words";
import { Details } from "../kit";
import { useSaveTarget } from "./save_target";

interface CardOptions extends Omit<ExportAccess, "activity"> {
  command: string[];
  purpose: string;
  stem: string;
  deepest: number;
  preset: Preset;
}

const CHART_KINDS = [
  ["sunburst", "Sunburst"],
  ["treemap", "Treemap"],
  ["icicle", "Icicle"],
] as const;
type ChartKind = (typeof CHART_KINDS)[number][0];
// What the chart can be written as. The command reads it from the file's ending: a web page unless the ending is a picture's.
const CHART_FILES = [
  ["html", "Web page"],
  ["png", "PNG"],
  ["svg", "SVG"],
  ["pdf", "PDF"],
] as const;
type ChartFile = (typeof CHART_FILES)[number][0];
// How large a picture is drawn, as width and height. The first is the command's own.
const PICTURE_SIZES = [
  ["", "1200 × 900"],
  ["1800x1350", "1800 × 1350"],
  ["2400x1800", "2400 × 1800"],
  ["3600x2700", "3600 × 2700"],
] as const;
const LIGHT_TEMPLATE = "plotly_white";
const COLOURS = [
  ["dark", "Dark"],
  ["light", "Light"],
] as const;
// Graphviz as the Apps page lists it.
const GRAPHVIZ_APP = "#/apps/graphviz";

// The graph as Graphviz text, written to a file by the command itself. `command` is its path as a list, `count(depth)` says how many boxes
// and arrows the file holds at a depth, for the line that says so before anything is written, and `programs` says what this machine has.
export function GraphvizCard({
  command,
  purpose,
  stem,
  deepest,
  count,
  programs,
  preset,
}: CardOptions & { count(depth: number): { boxes: number; arrows: number } }) {
  const [depth, setDepth] = useState(preset.max_depth || "");
  const [descriptions, setDescriptions] = useState(preset.no_include_help !== "on");
  const [busy, setBusy] = useState(false);
  const { outcome, say } = useOutcome();
  const flags = () => [...(depth ? ["--max-depth", depth] : []), ...(descriptions ? [] : ["--no-include-help"])];
  const { boxes, arrows } = count(depth ? Number(depth) : Infinity);
  const size = (
    <p className="stackops-explore-size">{`${boxes.toLocaleString()} ${boxes === 1 ? "box" : "boxes"} and ${plural(arrows, "arrow")}${descriptions ? ", each box with its one-line description" : ""}.`}</p>
  );
  const where = useSaveTarget(purpose, `~/${stem}.dot`, preset.output);
  const write = button({
    disabled: busy || !where.target,
    title: where.target ? "" : "Say where the file goes first",
    label: "Write the file",
    glyph: "download",
    onclick: () => save(),
  });
  const [copying, setCopying] = useState(false);
  const copy = button({
    disabled: copying,
    label: "Copy the text",
    glyph: "copy",
    title: "Copies the Graphviz text without writing a file",
    onclick: async () => {
      setCopying(true);
      let text = null;
      try {
        ({ text } = await capture([...command, ...flags()]));
      } catch (cause) {
        const error = asError(cause);
        say("bad", "The text could not be made", <p>The command that makes it stopped with a problem.</p>, <Details text={error.message} />);
      }
      // The browser can still refuse the copy, which it does when the page has lost the focus by the time the text is there.
      const copied = text !== null && (await copyText(text, "Write the file instead.").catch(() => null));
      if (copied && text !== null)
        say("good", "Copied", <p>{`${text.split("\n").length.toLocaleString()} lines of Graphviz text are on the clipboard.`}</p>);
      else if (copied === null) say("bad", "The browser did not allow the copy", <p>Press the button again, or write the file instead.</p>);
      setCopying(false);
    },
  });

  async function save() {
    const target = where.target;
    if (!target || busy || !(await confirmReplace(target, "The Graphviz text"))) return;
    setBusy(true);
    say("busy", "Writing the file");
    try {
      await capture([...command, ...flags(), "--output", target.path]);
      const drawn = `${target.path.replace(/\.(dot|gv)$/i, "")}.svg`;
      say(
        "good",
        "Written",
        <p>{pathChip(target.path)}</p>,
        programs.dot ? (
          <p className="stackops-explore-next">
            <span>Graphviz is installed here. This draws it:</span>
            {commandChip(["dot", "-Tsvg", target.path, "-o", drawn])}
          </p>
        ) : (
          <p className="stackops-explore-next">
            <span>Graphviz is not installed on this machine, so nothing here can draw the file yet.</span>
            <a className="link" href={GRAPHVIZ_APP}>
              Install Graphviz from the Apps page
            </a>
          </p>
        ),
      );
      where.written(target.path);
    } catch (cause) {
      const error = asError(cause);
      say(
        "bad",
        "The file was not written",
        <p>Check that the folder is there and can be written to, then try again.</p>,
        <Details text={error.message} />,
      );
    }
    setBusy(false);
  }

  return (
    <ExportCard
      id="dot"
      glyph="share"
      hue={205}
      title="Graphviz file"
      lede="The whole tree as a text file that Graphviz turns into a drawing."
      outcome={outcome}
      actions={
        <>
          <span className="spacer" />
          {copy}
          {write}
        </>
      }
      notes={<>{size}</>}
    >
      {where.field}
      {depthBox({ deepest, value: depth, onPick: setDepth })}
      {switchRow({
        label: "Descriptions in the boxes",
        hint: "Each box also says in a line what its command does.",
        on: descriptions,
        onToggle: setDescriptions,
      })}
    </ExportCard>
  );
}

// The chart the command draws with Plotly, saved as a file. It is always given a file to write: without one the command opens the chart in a
// browser on the machine that serves this page, which is nobody's screen to open windows on. `stem` starts the suggested file name.
export function ChartFileCard({
  activity,
  command,
  purpose,
  stem,
  deepest,
  programs,
  title,
  preset,
}: CardOptions & { activity: AppContext["activity"]; title: string }) {
  const [kind, setKind] = useState<ChartKind>(CHART_KINDS.find(([value]) => value === preset.view)?.[0] ?? "sunburst");
  const [ending, setEnding] = useState<ChartFile>("html");
  const [size, setSize] = useState("");
  const [depth, setDepth] = useState(preset.max_depth || "");
  const [light, setLight] = useState(preset.template === LIGHT_TEMPLATE);
  const [busy, setBusy] = useState(false);
  const { outcome, say } = useOutcome();
  const where = useSaveTarget(purpose, `~/${stem}-${kind}.${ending}`, preset.output);
  const picture = ending !== "html";
  const save = button({
    disabled: busy || !programs.uv || !where.target,
    title: !programs.uv ? "This needs uv, which is not installed" : !where.target ? "Say where the file goes first" : "",
    label: "Save the chart",
    glyph: "download",
    onclick: () => run(),
  });

  async function run() {
    const target = where.target;
    if (!target || busy || !(await confirmReplace(target, "The chart"))) return;
    setBusy(true);
    say("busy", "Drawing the chart", <p>Its output is in the Activity panel.</p>);
    try {
      const [width, height] = size.split("x");
      const runArguments = [
        ...command,
        kind,
        "--output",
        target.path,
        ...(depth ? ["--max-depth", depth] : []),
        ...(light ? ["--template", LIGHT_TEMPLATE] : []),
        ...(picture && size ? ["--width", width, "--height", height] : []),
      ];
      // Not as a terminal: the command refuses to open a viewer where nobody can answer, so even a missing file name could not open one.
      const task = await activity.start({ title, emoji: "📊", arguments: runArguments, interactive: false, reveal: true });
      const summary = await task.done;
      if (summary.exit_code === 0) {
        say(
          "good",
          "Saved",
          <p>{pathChip(target.path)}</p>,
          !picture && <p className="stackops-explore-next">Open the file in a browser to see it.</p>,
        );
        where.written(target.path);
      } else say("bad", "The chart was not saved", <p>The command stopped with a problem. The Activity panel shows what it said.</p>);
    } catch (cause) {
      const error = asError(cause);
      say("bad", "The chart was not saved", <p>The task that draws it could not be started.</p>, <Details text={error.message} />);
    }
    setBusy(false);
  }

  return (
    <ExportCard
      id="chart-file"
      glyph="chart"
      hue={265}
      title="Chart as a file"
      lede="The chart of the Chart tab, saved as a web page or a picture."
      outcome={outcome}
      off={!programs.uv}
      actions={
        <>
          <span className="spacer" />
          {save}
        </>
      }
      notes={
        <>
          {!programs.uv && uvMissing(programs, "The command fetches the chart library with it, so the chart cannot be saved without it.")}
          <p>{"The first time, the chart library is downloaded, so it needs the internet."}</p>
          <p>
            {picture
              ? "A picture is drawn with Chrome or Chromium, without a window. StackOps downloads a copy the first time if it finds none here."
              : "The saved page loads the chart library from the internet each time it is opened."}
          </p>
        </>
      }
    >
      {segmentField<ChartKind>({ label: "Chart", options: CHART_KINDS, chosen: kind, onPick: setKind })}
      {segmentField<ChartFile>({ label: "Save as", options: CHART_FILES, chosen: ending, onPick: setEnding })}
      {where.field}
      {depthBox({ deepest, value: depth, onPick: setDepth })}
      {picture && choiceBox({ label: "Picture size", options: PICTURE_SIZES, value: size, onPick: setSize })}
      {segmentField({ label: "Colours", options: COLOURS, chosen: light ? "light" : "dark", onPick: value => setLight(value === "light") })}
    </ExportCard>
  );
}
