import { useState } from "react";
import { asError } from "../../../../../scripts/state";
import { type BrowseModel, sizeAt } from "./model";
import { type ExportAccess, ExportCard, useOutcome, ExportGrid, uvMissing } from "./export_kit";
import type { Preset } from "../../../context";
import { button } from "../../../widgets";
import { ChartFileCard, GraphvizCard } from "./export_cards";
import { Details } from "../kit";
import { TOOLS } from "./words";

// The terminal browser: the same tree, walked with the keyboard. It is a program for a terminal, so it runs in the Activity panel.
function BrowserCard({ activity, programs }: ExportAccess) {
  const { outcome, say } = useOutcome();
  const [busy, setBusy] = useState(false);
  const start = button({
    disabled: busy || !programs.uv,
    label: "Open it in the Activity panel",
    glyph: "play",
    onclick: async () => {
      setBusy(true);
      try {
        await activity.start({ title: "Command browser", emoji: "📚", arguments: TOOLS.tui.split(" "), interactive: true, reveal: true, wide: true });
        say(null);
      } catch (cause) {
        const error = asError(cause);
        say("bad", "It did not start", <p>The Activity panel could not start the terminal browser.</p>, <Details text={error.message} />);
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

// The Export tab: the tree as a Graphviz file and as a chart file, and the terminal browser.
// `model` and `programs` are read when they are needed, since both arrive after the tab can be on screen.
export function Exports({ activity, programs, preset, part, model }: ExportAccess & { model: BrowseModel; preset: Preset; part: string }) {
  const common = { programs, preset, deepest: model.deepest, stem: "stackops-commands" };
  const dot = <GraphvizCard {...common} command={TOOLS.dot.split(" ")} purpose="stackops-commands-dot" count={depth => sizeAt(model, depth)} />;
  const chart = (
    <ChartFileCard {...common} activity={activity} command={TOOLS.view.split(" ")} purpose="stackops-commands-chart" title="Save the command chart" />
  );
  return (
    <div className="stackops-commands-exports">
      <ExportGrid part={part}>
        <div className="stackops-explore-column">
          {dot}
          <BrowserCard activity={activity} programs={programs} />
        </div>
        <div className="stackops-explore-column">{chart}</div>
      </ExportGrid>
    </div>
  );
}
