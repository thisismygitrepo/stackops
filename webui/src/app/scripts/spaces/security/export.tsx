import { useState } from "react";
import { useLookup } from "../../use_read";
import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { icon } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { showSheet } from "../../overlays";
import { button, notice, pathChip, skeleton } from "../../widgets";
import { formatBytes, plural } from "../../words";
import { RunPicker, useScans, type RunFilter } from "./run_picker";
import { createScanStarter } from "./scan_start";
import { checkExportPlace, exportRun, readExportPlan } from "./tools_api";
import { everyOption, part, PathBox, shownPath, statusLine, toolHead } from "./tools_kit";
import { outcomeCard } from "./tools_run";
import { EXPORT_FILES } from "./tools_words";

const PATH = "devops security export";
const LEDE = "Save one scan as four files in a folder of its own, to open in a spreadsheet or to keep somewhere else.";
const FIT: RunFilter = {
  label: "Ran to the end",
  accepts: run => ["completed", "completed_with_errors"].includes(run.status),
  note: () => "",
  sort: ["Most files", (first, second) => second.targets - first.targets],
};
const PLACES: Record<Wire.ExportPlaceState, ["good" | "bad", (place: Wire.ExportPlace) => string]> = {
  exists: ["bad", () => "Something is already there. An export needs a folder of its own, so add the name of a new one."],
  blocked: ["bad", () => "A folder cannot be made there. Choose a place you can write in."],
  new: [
    "good",
    place =>
      place.creates > 1
        ? `A new folder is made there, with the ${plural(place.creates - 1, "folder")} above it that ${place.creates === 2 ? "is" : "are"} missing.`
        : "A new folder is made there.",
  ],
};

// The files an export writes, each with what it is, how many rows it holds and its share of the whole as a bar.
function fileRows(files: Wire.ExportFile[]) {
  const largest = Math.max(...files.map(file => file.bytes), 1);
  return (
    <ul className="sec-export-files">
      {files.map((file, index) => (
        <li key={index}>
          <span className="sec-export-glyph">{icon("report", 16)}</span>
          <span className="sec-export-text">
            <strong>{file.name}</strong>
            <span>{`${EXPORT_FILES[file.name as keyof typeof EXPORT_FILES]}${file.rows === null ? "" : ` · ${plural(file.rows, "row")}`}`}</span>
          </span>
          <span className="sec-meter thin">
            <i className="go" style={{ "--share": file.bytes / largest } as React.CSSProperties} />
          </span>
          <span className="sec-export-size num">{formatBytes(file.bytes)}</span>
        </li>
      ))}
    </ul>
  );
}

// Export a scan, in a sheet: the saved scans to choose from, the four files the folder will hold with their real sizes, the folder they go
// to with a check that it is a new one, then the export, which answers with what it wrote. `preset.run` is the scan to start with and
// `preset.output` a folder to offer.

type Options = { context: AppContext; preset: Preset; close(): void };
export function open(context: AppContext, { preset }: { preset: Preset }) {
  if (preset.records_dir) return context.tools.open(PATH, { preset, plain: true });
  return showSheet({ label: "Export a scan", wide: true }, close => <Export context={context} preset={preset} close={close} />);
}

function Export({ context, preset, close }: Options) {
  const { activity, tools } = context;
  const { runs, current, choose, pending, warning } = useScans(preset.run);
  const { data: plan, error, refresh, loading } = useLookup(current, readExportPlan, 0);
  const [custom, change] = useState<string | undefined>(preset.output || undefined);
  const output = custom ?? (plan ? shownPath(plan.suggested) : "");
  const [checking, check] = useState<string>();
  const path = checking ?? output;
  const { data: place, error: problem, loading: looking, refresh: inspect } = useLookup(path === output ? path.trim() : "", checkExportPlace, 0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Wire.ExportOutcome>();
  const [failure, setFailure] = useState("");
  const ready = plan && !loading && !looking && place?.state === "new" && !busy && !done;
  async function run() {
    if (!plan || !ready) return;
    setBusy(true);
    setFailure("");
    try {
      setDone(await exportRun(plan.run.run_id, output));
    } catch (err) {
      setFailure(err instanceof Error ? err.message : String(err));
      inspect();
    } finally {
      setBusy(false);
    }
  }
  function status() {
    if (done) return statusLine("good", "The export is in this folder now.");
    if (!output.trim()) return statusLine("", "Name a folder for the export.");
    if (problem) return statusLine("bad", problem.message);
    if (looking || !place) return statusLine("busy", "Checking the folder");
    const [tone, words] = PLACES[place.state];
    return statusLine(tone, words(place));
  }
  const files = done?.files ?? plan?.files ?? [];
  const total = files.reduce((sum, file) => sum + file.bytes, 0);
  const contents = done ? (
    outcomeCard({
      tone: "good",
      title: "Exported",
      body: plural(files.length, "file") + ", " + formatBytes(total) + ", in a new folder.",
      extra: (
        <>
          <p className="sec-outcome-path">{pathChip(done.output)}</p>
          {fileRows(files)}
        </>
      ),
      actions: [button({ label: "Done", small: true, tone: "primary", onclick: close })],
    })
  ) : error ? (
    notice({
      glyph: "alert",
      tone: "bad",
      title: "This scan didn't load",
      body: error.message,
      action: button({ label: "Try again", small: true, glyph: "refresh", onclick: refresh }),
    })
  ) : loading ? (
    skeleton(3, "row")
  ) : (
    <>
      {fileRows(files)}
      <p className="sec-tool-hint">
        {plural(files.length, "file")}, {formatBytes(total)} in all. The scan itself stays where it is.
      </p>
    </>
  );
  return (
    <>
      <div className="sheet-body">
        {toolHead(PATH, LEDE)}
        <div className="sec-tool" inert={busy}>
          {pending ||
            (!runs.length ? (
              notice({
                glyph: "clock",
                title: "No scans yet",
                body: "An export saves one scan as files. Once a scan has run, it can be exported from here.",
                action: button({
                  label: "Scan every app",
                  glyph: "shield",
                  tone: "primary",
                  onclick: () => {
                    close();
                    createScanStarter(context).everything();
                  },
                }),
              })
            ) : (
              <>
                {part(
                  "Scan",
                  <RunPicker
                    runs={runs}
                    picked={current}
                    fit={FIT}
                    onPick={id => {
                      setDone(undefined);
                      setFailure("");
                      choose(id);
                      if (!custom?.trim()) {
                        change(undefined);
                        check(undefined);
                      }
                    }}
                  />,
                )}
                {part("What the folder will hold", <div className="sec-tool-holder">{contents}</div>)}
                {part(
                  "Where it goes",
                  <PathBox
                    label="Folder for the export"
                    placeholder="A folder that is not there yet"
                    value={output}
                    kind="folder"
                    fresh
                    purpose="security-export"
                    onInput={text => {
                      setDone(undefined);
                      setFailure("");
                      change(text);
                      check("");
                    }}
                    onChange={check}
                  />,
                  status(),
                )}
              </>
            ))}
        </div>
      </div>
      <div className="sheet-foot">
        {agentButton(activity, { commands: [PATH] })}
        {everyOption({ tools, sheet: { close }, path: PATH, preset })}
        <span className="tool-problem">{failure || warning}</span>
        {button({ label: "Export", glyph: "up", tone: "primary", onclick: run, disabled: !ready })}
      </div>
    </>
  );
}
