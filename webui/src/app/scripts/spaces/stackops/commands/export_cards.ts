import { asError } from "../../../../../scripts/state";
import { type ExportAccess, allOptions, choiceBox, commandChip, confirmReplace, depthBox, exportCard, switchRow, uvMissing } from "./export_kit";
import type { AppContext, Preset } from "../../../context";
import { h } from "../../../../../scripts/dom";
import { capture } from "../../../data";
import { button, copyText, pathChip, segmented } from "../../../widgets";
import { plural } from "../../../words";
import { createSaveTarget } from "./save_target";

interface CardOptions extends Omit<ExportAccess, "activity"> {
  command: string[];
  purpose: string;
  stem: string;
  deepest: number;
  preset: Preset;
}

const CHART_KINDS = [["", "Sunburst"], ["treemap", "Treemap"], ["icicle", "Icicle"]] as const;
const DEFAULT_KIND = "sunburst";
// What the chart can be written as. The command reads it from the file's ending: a web page unless the ending is a picture's.
const CHART_FILES = [["", "A web page (.html)"], ["png", "A picture (.png)"], ["svg", "A picture that scales (.svg)"], ["pdf", "A PDF (.pdf)"]] as const;
const LIGHT_TEMPLATE = "plotly_white";
// Graphviz as the Apps page lists it.
const GRAPHVIZ_APP = "#/apps/graphviz";

// The graph as Graphviz text, written to a file by the command itself. `command` is its path as a list, `count(depth)` says how many boxes
// and arrows the file holds at a depth, for the line that says so before anything is written, and `programs()` says what this machine has.
export function graphvizCard({ tools, command, purpose, stem, deepest, count, programs, preset }: CardOptions & { count(depth: number): { boxes: number; arrows: number } }) {
  let depth = preset.max_depth ? String(preset.max_depth) : "";
  let descriptions = preset.no_include_help !== "on";
  let busy = false;
  const card = exportCard({ id: "dot", glyph: "share", hue: 205, title: "Graphviz file", lede: "The whole tree as a text file that Graphviz turns into a drawing." });
  const flags = () => [...(depth ? ["--max-depth", depth] : []), ...(descriptions ? [] : ["--no-include-help"])];
  const size = h("p", { class: "stackops-explore-size" });
  const paintSize = () => {
    const { boxes, arrows } = count(depth ? Number(depth) : Infinity);
    size.textContent = `${boxes.toLocaleString()} ${boxes === 1 ? "box" : "boxes"} and ${plural(arrows, "arrow")}${descriptions ? ", each box with its one-line description" : ""}.`;
  };
  const where = createSaveTarget({ label: "Where to save it", purpose, suggest: () => `~/${stem}.dot`, value: preset.output, onChange: () => sync() });
  const write = button({ label: "Write the file", glyph: "download", tone: "primary", onclick: () => save() });
  const copy = button({
    label: "Copy the text", glyph: "copy", title: "Copies the Graphviz text without writing a file",
    onclick: async () => {
      copy.disabled = true;
      let text = null;
      try {
        ({ text } = await capture([...command, ...flags()]));
      } catch (cause) {
        const error = asError(cause);
        card.say("bad", "The text could not be made", h("p", { text: error.message }));
      }
      // The browser can still refuse the copy, which it does when the page has lost the focus by the time the text is there.
      const copied = text !== null && (await copyText(text, "Write the file instead.").catch(() => null));
      if (copied && text !== null) card.say("good", "Copied", h("p", { text: `${text.split("\n").length.toLocaleString()} lines of Graphviz text are on the clipboard.` }));
      else if (copied === null) card.say("bad", "The browser did not allow the copy", h("p", { text: "Press the button again, or write the file instead." }));
      copy.disabled = false;
    },
  });

  function sync() {
    write.disabled = busy || where.read() === null;
    write.title = where.read() === null ? "Say where the file goes first" : "";
  }

  async function save() {
    const target = where.read();
    if (!target || busy || !(await confirmReplace(target, "The Graphviz text"))) return;
    busy = true;
    sync();
    card.say("busy", "Writing the file");
    try {
      await capture([...command, ...flags(), "--output", target.path]);
      const drawn = `${target.path.replace(/\.(dot|gv)$/i, "")}.svg`;
      card.say(
        "good", "Written", h("p", {}, pathChip(target.path)),
        programs().dot
          ? h("p", { class: "stackops-explore-next" }, h("span", { text: "Graphviz is installed here. This draws it:" }), commandChip(["dot", "-Tsvg", target.path, "-o", drawn]))
          : h("p", { class: "stackops-explore-next" }, h("span", { text: "Graphviz is not installed on this machine, so nothing here can draw the file yet." }), h("a", { class: "link", href: GRAPHVIZ_APP, text: "Install Graphviz from the Apps page" })),
      );
      await where.written(target.path);
    } catch (cause) {
      const error = asError(cause);
      card.say("bad", "The file was not written", h("p", { text: error.message }));
    }
    busy = false;
    sync();
  }

  card.body.append(
    h("div", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: "Where to save it" })), where.element),
    depthBox({ deepest, value: depth, onPick: (value) => ((depth = value), paintSize()) }),
    switchRow({ label: "Descriptions in the boxes", hint: "Each box also says in a line what its command does.", on: descriptions, onToggle: (on) => ((descriptions = on), paintSize()) }),
  );
  card.note(size);
  card.actions.append(allOptions(tools, command.join(" ")), h("span", { class: "spacer" }), copy, write);
  paintSize();
  sync();
  return card;
}

// The chart the command draws with Plotly, saved as a file. It is always given a file to write: without one the command opens the chart in a
// browser on the machine that serves this page, which is nobody's screen to open windows on. `stem` starts the suggested file name.
export function chartFileCard({ activity, tools, command, purpose, stem, deepest, programs, title, preset }: CardOptions & { activity: AppContext["activity"]; title: string }) {
  let kind = CHART_KINDS.some(([value]) => value === preset.view) ? preset.view : "";
  let ending = "";
  let depth = preset.max_depth ? String(preset.max_depth) : "";
  let light = preset.template === LIGHT_TEMPLATE;
  let busy = false;
  const card = exportCard({ id: "chart-file", glyph: "chart", hue: 265, title: "Chart as a file", lede: "The chart of the Chart tab, drawn by the command and saved as a web page or a picture." });
  const where = createSaveTarget({ label: "Where to save it", purpose, suggest: () => `~/${stem}-${kind || DEFAULT_KIND}.${ending || "html"}`, value: preset.output, onChange: () => sync() });
  const save = button({ label: "Save the chart", glyph: "download", tone: "primary", onclick: () => run() });
  const colours = segmented([["dark", "Dark"], ["light", "Light"]], (value) => {
    light = value === "light";
    colours.set(value);
  });
  colours.set(light ? "light" : "dark");

  function sync() {
    const ready = where.read() !== null && programs().uv;
    save.disabled = busy || !ready;
    save.title = !programs().uv ? "This needs uv, which is not installed" : where.read() === null ? "Say where the file goes first" : "";
    card.element.classList.toggle("off", !programs().uv);
    card.note(
      !programs().uv && uvMissing(programs(), "The command fetches the chart library with it, so the chart cannot be saved without it."),
      "It runs in the Activity panel. The first run downloads the chart library with uv, so it needs the internet.",
      ending === "" ? "The saved page loads the chart library from the internet each time it is opened." : "A picture is drawn with Chrome or Chromium, without a window. StackOps downloads a copy the first time if it finds none here.",
    );
  }

  async function run() {
    const target = where.read();
    if (!target || busy || !(await confirmReplace(target, "The chart"))) return;
    busy = true;
    sync();
    card.say("busy", "Drawing the chart", h("p", { text: "Its output is in the Activity panel." }));
    try {
      const runArguments = [...command, kind || DEFAULT_KIND, "--output", target.path, ...(depth ? ["--max-depth", depth] : []), ...(light ? ["--template", LIGHT_TEMPLATE] : [])];
      // Not as a terminal: the command refuses to open a viewer where nobody can answer, so even a missing file name could not open one.
      const task = await activity.start({ title, emoji: "📊", arguments: runArguments, interactive: false, reveal: true });
      const summary = await task.done;
      if (summary.exit_code === 0) {
        card.say("good", "Saved", h("p", {}, pathChip(target.path)), ending === "" && h("p", { class: "stackops-explore-next", text: "Open the file in a browser to see it." }));
        await where.written(target.path);
      } else card.say("bad", "The chart was not saved", h("p", { text: "The Activity panel shows what the command said." }));
    } catch (cause) {
      const error = asError(cause);
      card.say("bad", "The chart was not saved", h("p", { text: error.message }));
    }
    busy = false;
    sync();
  }

  card.body.append(
    choiceBox({ label: "Chart", options: CHART_KINDS, value: kind, onPick: (value) => ((kind = value), where.resuggest()) }),
    choiceBox({ label: "Save as", options: CHART_FILES, onPick: (value) => ((ending = value), where.resuggest(), sync()) }),
    h("div", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: "Where to save it" })), where.element),
    depthBox({ deepest, value: depth, onPick: (value) => (depth = value) }),
    h("div", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: "Colours" })), colours.element),
  );
  card.actions.append(allOptions(tools, command.join(" ")), h("span", { class: "spacer" }), save);
  sync();
  return card;
}
