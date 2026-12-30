import { useState } from "react";
import { asError } from "../../../../../scripts/state";
import { type BrowseModel, sizeAt } from "./model";
import { type ExportAccess, allOptions, ExportCard, useOutcome, ExportGrid, uvMissing } from "./export_kit";
import type { AppContext, Preset } from "../../../context";
import { button } from "../../../widgets";
import { ChartFileCard, GraphvizCard } from "./export_cards";
import { TOOLS, tabAddress } from "./words";

// The terminal browser: the same tree, walked with the keyboard. It is a program for a terminal, so it runs in the Activity panel.
function BrowserCard({ activity, tools, programs }: ExportAccess) {
  const { outcome, say } = useOutcome();
  const [busy, setBusy] = useState(false);
  const start = button({
    disabled: busy || !programs.uv,
    label: "Open it in the Activity panel",
    glyph: "play",
    tone: "primary",
    onclick: async () => {
      setBusy(true);
      try {
        await activity.start({ title: "Command browser", emoji: "📚", arguments: TOOLS.tui.split(" "), interactive: true, reveal: true, wide: true });
        say(null);
      } catch (cause) {
        const error = asError(cause);
        say("bad", "It did not start", <p>{error.message}</p>);
      }
      setBusy(false);
    },
  });

  return (
    <ExportCard
      id="tui"
      glyph="terminal"
      hue={150}
      title="Terminal browser"
      lede="The same tree in a terminal, walked with the arrow keys."
      outcome={outcome}
      off={!programs.uv}
      actions={
        <>
          {allOptions(tools, TOOLS.tui)}
          <span className="spacer" />
          {start}
        </>
      }
      notes={
        <>
          {!programs.uv && uvMissing(programs, "The browser is fetched and started with it, so it cannot open without it.")}
          <p>{"The first run downloads what it is drawn with, so it needs the internet. Press q in it to leave."}</p>
        </>
      }
    />
  );
}

// The three tools this page does itself, as they are in a terminal: still one press away for whoever wants the terminal's version.
function TerminalCard({ tools }: { tools: AppContext["tools"] }) {
  const offer = (label: string, path: string, title: string) =>
    button({ label, glyph: "terminal", title, onclick: () => tools.open(path, { plain: true }) });

  return (
    <ExportCard
      id="terminal"
      glyph="code"
      hue={20}
      title="The same in a terminal"
      lede="The Browse tab searches, walks the tree and builds a command's line. These are the terminal's versions of those three."
      actions={
        <>
          {offer("Search with a picker", TOOLS.search, "A fuzzy picker over every command, with a summary of the one picked")}
          {offer("Pick, fill in and run", TOOLS.run, "Asks for each option in turn, then types, runs or prints the line")}
          {offer("Print the tree", TOOLS.tree, "The whole tree drawn as text")}
        </>
      }
    />
  );
}

// The Export tab: the tree as a Graphviz file and as a chart file, the terminal browser, and the terminal's own search, runner and tree.
// `model` and `programs` are read when they are needed, since both arrive after the tab can be on screen.
export function Exports({ activity, tools, programs, preset, part, model }: ExportAccess & { model: BrowseModel; preset: Preset; part: string }) {
  const common = { tools, programs, preset, deepest: model.deepest, stem: "stackops-commands" };
  const dot = <GraphvizCard {...common} command={TOOLS.dot.split(" ")} purpose="stackops-commands-dot" count={depth => sizeAt(model, depth)} />;
  const chart = (
    <ChartFileCard
      {...common}
      activity={activity}
      command={TOOLS.view.split(" ")}
      purpose="stackops-commands-chart"
      title="Save the command chart"
      link={tabAddress("chart")}
    />
  );
  const terminal = <TerminalCard tools={tools} />;
  return (
    <div className="stackops-commands-exports">
      <ExportGrid part={part}>
        <div className="stackops-explore-column">
          {dot}
          <BrowserCard activity={activity} tools={tools} programs={programs} />
          {terminal}
        </div>
        <div className="stackops-explore-column">{chart}</div>
      </ExportGrid>
    </div>
  );
}
