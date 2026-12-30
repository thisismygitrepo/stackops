import { useState } from "react";
import { asError } from "../../../../../scripts/state";
import { type BrowseModel, sizeAt } from "./model";
import { type ExportAccess, allOptions, confirmReplace, ExportCard, useOutcome, ExportGrid, short } from "../commands/export_kit";
import type * as Wire from "../../../../../api/contracts";
import type { AppContext, Preset } from "../../../context";
import { capture } from "../../../data";
import { confirmAction } from "../../../overlays";
import { button, pathChip } from "../../../widgets";
import { ChartFileCard, GraphvizCard } from "../commands/export_cards";
import { useSaveTarget } from "../commands/save_target";
import { TOOLS, countEntries, tabAddress } from "./words";

interface ApiAccess {
  view: Wire.ApiView;
  model: BrowseModel;
  onWritten(): void;
}

// The list as a JSON file, written by the command: afresh from the code and the docs on a source folder, else a copy of the shipped list.
function JsonCard({ tools, view, preset }: Pick<AppContext, "tools"> & { view: Wire.ApiView; preset: Preset }) {
  const [busy, setBusy] = useState(false);
  const command = TOOLS.dump.split(" ");
  const { outcome, say } = useOutcome();
  const where = useSaveTarget("stackops-api-json", "~/stackops-python-api.json", preset.output);
  const write = button({
    disabled: busy || !where.target,
    title: where.target ? "" : "Say where the file goes first",
    label: "Write the file",
    glyph: "download",
    tone: "primary",
    onclick: () => save(),
  });
  async function save() {
    const target = where.target;
    if (!target || busy || !(await confirmReplace(target, "The list"))) return;
    setBusy(true);
    say("busy", "Writing the file");
    try {
      await capture([...command, target.path]);
      say("good", "Written", <p>{pathChip(target.path)}</p>);
      where.written(target.path);
    } catch (cause) {
      const error = asError(cause);
      say("bad", "The file was not written", <p>{error.message}</p>);
    }
    setBusy(false);
  }

  return (
    <ExportCard
      id="dump"
      glyph="report"
      hue={165}
      title="The list as a JSON file"
      lede="Every entry with its kind, how it is called, its description and where it lives, for a program to read."
      outcome={outcome}
      actions={
        <>
          {allOptions(tools, TOOLS.dump)}
          <span className="spacer" />
          {write}
        </>
      }
      notes={
        <>
          {view.live
            ? "It is read afresh from the code and the docs when the file is written."
            : "This copy of StackOps is installed as a package, so the file is a copy of the list shipped with it."}
        </>
      }
    >
      {where.field}
    </ExportCard>
  );
}

// The list that ships inside StackOps, which people who install the package get. It is a tracked file of the source folder, written by the
// same command, so bringing it up to date is only possible there and is asked about first.
function ShippedCard({ view, model, onWritten }: ApiAccess) {
  const { live, shipped, shipped_file: file } = view;
  const fresh = model.counts.fresh;
  const behind = live && shipped ? fresh + shipped.gone.length : 0;
  const { outcome, say } = useOutcome();
  const [busy, setBusy] = useState(false);
  const update = button({
    disabled: busy || !live || behind === 0,
    label: "Bring it up to date",
    glyph: "sync",
    tone: "primary",
    onclick: () => run(),
  });
  async function run() {
    if (!live || !shipped) return;
    const body = `This rewrites ${short(file)}, a file that git tracks in the source folder, with the list as the code and the docs give it now. That adds ${countEntries(fresh)} and removes ${shipped.gone.length.toLocaleString()} names. Nothing is committed.`;
    if (!(await confirmAction({ title: "Rewrite the shipped list?", body, confirm: "Rewrite it" }))) return;
    setBusy(true);
    say("busy", "Writing the file");
    try {
      await capture([...TOOLS.dump.split(" "), file]);
      say("good", "The shipped list is up to date", <p>The file is changed in the source folder and waits to be committed.</p>);
      onWritten();
    } catch (cause) {
      const error = asError(cause);
      say("bad", "The file was not written", <p>{error.message}</p>);
      setBusy(false);
    }
  }

  return (
    <ExportCard
      id="shipped"
      glyph="cube"
      hue={28}
      title="The list shipped with StackOps"
      lede="The copy of this list inside the package. Whoever installs StackOps without its source gets that one."
      outcome={outcome}
      off={!live}
      actions={
        <>
          <span className="spacer" />
          {update}
        </>
      }
      notes={
        <>
          {!live && (
            <p className="warn">
              This copy of StackOps is installed as a package. The shipped list can only be rewritten from a source folder, where the code and the
              docs it is made from are.
            </p>
          )}
          {live && shipped !== null && behind > 0 && (
            <p className="warn">{`It is behind the code. ${countEntries(fresh)} are not in it yet, and ${shipped.gone.length.toLocaleString()} names it lists are gone.`}</p>
          )}
          <p>{live && behind === 0 && "It holds what the code and the docs give now. There is nothing to write."}</p>
        </>
      }
    >
      {" "}
      {
        <dl className="facts">
          <dt>File</dt>
          <dd>{pathChip(file)}</dd>
          {live && <dt>Holds</dt>}
          {live && shipped && <dd>{`${shipped.entries.toLocaleString()} names in ${shipped.modules.toLocaleString()} modules`}</dd>}
        </dl>
      }
    </ExportCard>
  );
}

// The tools this page does itself, as they are in a terminal.
function TerminalCard({ tools }: { tools: AppContext["tools"] }) {
  const offer = (label: string, path: string, title: string) =>
    button({ label, glyph: "terminal", title, onclick: () => tools.open(path, { plain: true }) });

  return (
    <ExportCard
      id="terminal"
      glyph="code"
      hue={20}
      title="The same in a terminal"
      lede="The Browse tab searches the list, shows it module by module and says how it is chosen. These are the terminal's versions."
      actions={
        <>
          {offer("Search with a picker", TOOLS.search, "A fuzzy picker over every entry, with a summary of the one picked")}
          {offer("Print the tree", TOOLS.tree, "The whole list drawn as a tree of text")}
          {offer("Print the rules", TOOLS.explain, "The rules that decide what is in the list")}
        </>
      }
    />
  );
}

// The Export tab: the list as JSON, the shipped copy of it, the graph as a Graphviz file and as a chart file, and the terminal's versions.
// `view`, `model` and `programs` are read when the cards are made, which is once the list has arrived.
export function Exports({
  activity,
  tools,
  programs,
  preset,
  part,
  model,
  view,
  onWritten,
}: ExportAccess & ApiAccess & { model: BrowseModel; preset: Preset; part: string }) {
  const common = { tools, programs, preset, deepest: model.deepest, stem: "stackops-python-api" };
  const dot = <GraphvizCard {...common} command={TOOLS.dot.split(" ")} purpose="stackops-api-dot" count={depth => sizeAt(model, depth)} />;
  const chart = (
    <ChartFileCard
      {...common}
      activity={activity}
      command={TOOLS.view.split(" ")}
      purpose="stackops-api-chart"
      title="Save the Python API chart"
      link={tabAddress("chart")}
    />
  );
  const terminal = <TerminalCard tools={tools} />;
  return (
    <div className="stackops-api-exports">
      <ExportGrid part={part}>
        <div className="stackops-explore-column">
          <JsonCard tools={tools} view={view} preset={preset} />
          <ShippedCard view={view} model={model} onWritten={onWritten} />
          {dot}
        </div>
        <div className="stackops-explore-column">
          {chart}
          {terminal}
        </div>
      </ExportGrid>
    </div>
  );
}
