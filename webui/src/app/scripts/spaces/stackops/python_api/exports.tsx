import { useState } from "react";
import { asError } from "../../../../../scripts/state";
import { type BrowseModel, sizeAt } from "./model";
import { type ExportAccess, confirmReplace, ExportCard, useOutcome, ExportGrid, short } from "../commands/export_kit";
import type * as Wire from "../../../../../api/contracts";
import type { Preset } from "../../../context";
import { capture } from "../../../data";
import { confirmAction } from "../../../overlays";
import { button, pathChip } from "../../../widgets";
import { ChartFileCard, GraphvizCard } from "../commands/export_cards";
import { useSaveTarget } from "../commands/save_target";
import { Details } from "../kit";
import { TOOLS, countEntries } from "./words";

interface ApiAccess {
  view: Wire.ApiView;
  model: BrowseModel;
  onWritten(): void;
}

// The list as a JSON file, written by the command: afresh from the code and the docs on a source folder, else a copy of the shipped list.
function JsonCard({ view, preset }: { view: Wire.ApiView; preset: Preset }) {
  const [busy, setBusy] = useState(false);
  const command = TOOLS.dump.split(" ");
  const { outcome, say } = useOutcome();
  const where = useSaveTarget("stackops-api-json", "~/stackops-python-api.json", preset.output);
  const write = button({
    disabled: busy || !where.target,
    title: where.target ? "" : "Say where the file goes first",
    label: "Write the file",
    glyph: "download",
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
      id="dump"
      glyph="report"
      hue={165}
      title="The list as a JSON file"
      lede="Every entry with its kind, how it is called, its description and where it lives, for a program to read."
      outcome={outcome}
      actions={
        <>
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
    onclick: () => run(),
  });
  async function run() {
    if (!live || !shipped) return;
    const body = `This rewrites ${short(file)}, a file that git tracks in the source folder, with the list as the code and the docs give it now. That adds ${countEntries(fresh)} and removes ${shipped.gone.length.toLocaleString()} ${shipped.gone.length === 1 ? "name" : "names"}. Nothing is committed.`;
    if (!(await confirmAction({ title: "Rewrite the shipped list?", body, confirm: "Rewrite it" }))) return;
    setBusy(true);
    say("busy", "Writing the file");
    try {
      await capture([...TOOLS.dump.split(" "), file]);
      say("good", "The shipped list is up to date", <p>The file is changed in the source folder and waits to be committed.</p>);
      onWritten();
    } catch (cause) {
      const error = asError(cause);
      say(
        "bad",
        "The file was not written",
        <p>Check that the folder is there and can be written to, then try again.</p>,
        <Details text={error.message} />,
      );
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
            <p className="warn">{`It is behind the code: ${[fresh > 0 && `${countEntries(fresh)} to add`, shipped.gone.length > 0 && `${shipped.gone.length.toLocaleString()} gone ${shipped.gone.length === 1 ? "name" : "names"} to remove`].filter(Boolean).join(" and ")}.`}</p>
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

// The Export tab: the list as JSON, the shipped copy of it, and the graph as a Graphviz file and as a chart file.
// `view`, `model` and `programs` are read when the cards are made, which is once the list has arrived.
export function Exports({
  activity,
  programs,
  preset,
  part,
  model,
  view,
  onWritten,
}: ExportAccess & ApiAccess & { model: BrowseModel; preset: Preset; part: string }) {
  const common = { programs, preset, deepest: model.deepest, stem: "stackops-python-api" };
  const dot = <GraphvizCard {...common} command={TOOLS.dot.split(" ")} purpose="stackops-api-dot" count={depth => sizeAt(model, depth)} />;
  const chart = (
    <ChartFileCard {...common} activity={activity} command={TOOLS.view.split(" ")} purpose="stackops-api-chart" title="Save the Python API chart" />
  );
  return (
    <div className="stackops-api-exports">
      <ExportGrid part={part}>
        <div className="stackops-explore-column">
          <JsonCard view={view} preset={preset} />
          <ShippedCard view={view} model={model} onWritten={onWritten} />
        </div>
        <div className="stackops-explore-column">
          {dot}
          {chart}
        </div>
      </ExportGrid>
    </div>
  );
}
