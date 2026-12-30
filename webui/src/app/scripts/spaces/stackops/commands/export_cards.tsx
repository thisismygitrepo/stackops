import { useState } from "react";
import { Segments } from "../../../controls";
import { asError } from "../../../../../scripts/state";
import {
  type ExportAccess,
  allOptions,
  choiceBox,
  commandChip,
  confirmReplace,
  depthBox,
  ExportCard,
  useOutcome,
  switchRow,
  uvMissing,
} from "./export_kit";
import type { AppContext, Preset } from "../../../context";
import { capture } from "../../../data";
import { button, copyText, pathChip } from "../../../widgets";
import { plural } from "../../../words";
import { useSaveTarget } from "./save_target";

interface CardOptions extends Omit<ExportAccess, "activity"> {
  command: string[];
  purpose: string;
  stem: string;
  deepest: number;
  preset: Preset;
}

const CHART_KINDS = [
  ["", "Sunburst"],
  ["treemap", "Treemap"],
  ["icicle", "Icicle"],
] as const;
const DEFAULT_KIND = "sunburst";
// What the chart can be written as. The command reads it from the file's ending: a web page unless the ending is a picture's.
const CHART_FILES = [
  ["", "A web page (.html)"],
  ["png", "A picture (.png)"],
  ["svg", "A picture that scales (.svg)"],
  ["pdf", "A PDF (.pdf)"],
] as const;
const LIGHT_TEMPLATE = "plotly_white";
// Graphviz as the Apps page lists it.
const GRAPHVIZ_APP = "#/apps/graphviz";

// The graph as Graphviz text, written to a file by the command itself. `command` is its path as a list, `count(depth)` says how many boxes
// and arrows the file holds at a depth, for the line that says so before anything is written, and `programs` says what this machine has.
export function GraphvizCard({
  tools,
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
    tone: "primary",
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
        say("bad", "The text could not be made", <p>{error.message}</p>);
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
      say("bad", "The file was not written", <p>{error.message}</p>);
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
          {allOptions(tools, command.join(" "))}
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
  tools,
  command,
  purpose,
  stem,
  deepest,
  programs,
  title,
  preset,
  link,
}: CardOptions & { activity: AppContext["activity"]; title: string; link: string }) {
  const [kind, setKind] = useState(CHART_KINDS.some(([value]) => value === preset.view) ? preset.view : "");
  const [ending, setEnding] = useState("");
  const [depth, setDepth] = useState(preset.max_depth || "");
  const [light, setLight] = useState(preset.template === LIGHT_TEMPLATE);
  const [busy, setBusy] = useState(false);
  const { outcome, say } = useOutcome();
  const where = useSaveTarget(purpose, `~/${stem}-${kind || DEFAULT_KIND}.${ending || "html"}`, preset.output);
  const save = button({
    disabled: busy || !programs.uv || !where.target,
    title: !programs.uv ? "This needs uv, which is not installed" : !where.target ? "Say where the file goes first" : "",
    label: "Save the chart",
    glyph: "download",
    tone: "primary",
    onclick: () => run(),
  });

  async function run() {
    const target = where.target;
    if (!target || busy || !(await confirmReplace(target, "The chart"))) return;
    setBusy(true);
    say("busy", "Drawing the chart", <p>Its output is in the Activity panel.</p>);
    try {
      const runArguments = [
        ...command,
        kind || DEFAULT_KIND,
        "--output",
        target.path,
        ...(depth ? ["--max-depth", depth] : []),
        ...(light ? ["--template", LIGHT_TEMPLATE] : []),
      ];
      // Not as a terminal: the command refuses to open a viewer where nobody can answer, so even a missing file name could not open one.
      const task = await activity.start({ title, emoji: "📊", arguments: runArguments, interactive: false, reveal: true });
      const summary = await task.done;
      if (summary.exit_code === 0) {
        say(
          "good",
          "Saved",
          <p>{pathChip(target.path)}</p>,
          ending === "" && <p className="stackops-explore-next">Open the file in a browser to see it.</p>,
        );
        where.written(target.path);
      } else say("bad", "The chart was not saved", <p>The Activity panel shows what the command said.</p>);
    } catch (cause) {
      const error = asError(cause);
      say("bad", "The chart was not saved", <p>{error.message}</p>);
    }
    setBusy(false);
  }

  return (
    <ExportCard
      id="chart-file"
      glyph="chart"
      hue={265}
      title="Chart as a file"
      lede="The chart of the Chart tab, drawn by the command and saved as a web page or a picture."
      outcome={outcome}
      off={!programs.uv}
      link={link}
      actions={
        <>
          {allOptions(tools, command.join(" "))}
          <span className="spacer" />
          {save}
        </>
      }
      notes={
        <>
          {!programs.uv && uvMissing(programs, "The command fetches the chart library with it, so the chart cannot be saved without it.")}
          <p>{"It runs in the Activity panel. The first run downloads the chart library with uv, so it needs the internet."}</p>
          {ending === ""
            ? "The saved page loads the chart library from the internet each time it is opened."
            : "A picture is drawn with Chrome or Chromium, without a window. StackOps downloads a copy the first time if it finds none here."}
        </>
      }
    >
      {" "}
      {choiceBox({ label: "Chart", options: CHART_KINDS, value: kind, onPick: setKind })}
      {choiceBox({ label: "Save as", options: CHART_FILES, onPick: setEnding, value: ending })}
      {where.field}
      {depthBox({ deepest, value: depth, onPick: setDepth })}
      {
        <div className="field">
          <span className="field-label">
            <span>Colours</span>
          </span>
          {
            <Segments
              options={[
                ["dark", "Dark"],
                ["light", "Light"],
              ]}
              chosen={light ? "light" : "dark"}
              onPick={v => setLight(v === "light")}
            />
          }
        </div>
      }
    </ExportCard>
  );
}
