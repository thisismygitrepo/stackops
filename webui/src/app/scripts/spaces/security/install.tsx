import { useRef, useState } from "react";
import { useLifetime, useLookup } from "../../use_read";
import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { markStale } from "../../data";
import { confirmAction, showSheet } from "../../overlays";
import { avatar, button, notice, pill, skeleton } from "../../widgets";
import { plural } from "../../words";
import { InstallPlan, keyOf } from "./install_plan";
import { RunPicker, useScans, type RunFilter } from "./run_picker";
import { readInstallPlan } from "./tools_api";
import { everyOption, part, shownPath, toolHead } from "./tools_kit";
import { outcomeCard, RunCard, useWatched } from "./tools_run";

const PATH = "devops security install";
const TOKENS = PATH.split(" ");
const SCAN_PATH = "devops security scan";
const LEDE = "Put apps back from the copies a scan uploaded, once the scan found them clean.";
const FIT: RunFilter = {
  label: "With apps to install",
  accepts: run => run.installable > 0,
  note: run => (run.installable > 0 ? `${run.installable} to install` : "Nothing to install"),
  sort: ["Most to install", (first, second) => second.installable - first.installable],
};

const SAID_LIMIT = 200;

// What the installer said about each download that failed: the first sentence after the link it failed on. Several downloads print at once,
// so what follows that sentence may belong to another app.
function failuresIn(text: string) {
  const sentences = text
    .replace(/\s*\n\s*/g, " ")
    .split("Failed to install app")
    .slice(1);
  return sentences
    .map(sentence =>
      sentence
        .slice(sentence.indexOf(": ") + 2)
        .split(/(?<=\.)\s/)[0]
        .trim()
        .slice(0, SAID_LIMIT),
    )
    .filter(Boolean);
}

// Install from a scan, in a sheet over the scan it belongs to: the saved scans to choose from, what the chosen one would install and what it
// leaves alone and why, the apps to tick, then the install as a task this sheet watches, and what came of it for each app.
// `preset.run` is the scan to start with and `preset.name` the one app to tick.

type Options = { context: AppContext; preset: Preset; close(): void };
export function open(context: AppContext, { preset }: { preset: Preset }) {
  if (preset.records_dir) return context.tools.open(PATH, { preset, plain: true });
  return showSheet({ label: "Install from a scan", wide: true }, close => <Install context={context} preset={preset} close={close} />);
}

function Install({ context: { activity, tools }, preset, close }: Options) {
  const scans = useScans(preset.run, FIT);
  const { data: current, error, loading, refresh } = useLookup(scans.current, readInstallPlan, 0);
  const watched = useWatched(activity);
  const signal = useLifetime();
  const [picked, choose] = useState<Set<string>>();
  const [note, batchNote] = useState("");
  const [outcome, setOutcome] = useState<React.ReactNode>();
  const stopped = useRef(false);
  const able = current?.rows.filter(entry => entry.reason === "ready") ?? [];
  const asked = able.filter(entry => keyOf(entry) === preset.name?.toLowerCase());
  const chosen = picked ?? new Set((asked.length ? asked : able).map(keyOf));
  const going = able.filter(entry => chosen.has(keyOf(entry)));
  const ready = going.length && !loading && !note && !outcome;
  const scanWithUpload = () => {
    close();
    tools.open(SCAN_PATH, { preset: { all_apps: "on", upload: "on" } });
  };
  function loadPlan(id: string) {
    choose(undefined);
    setOutcome(undefined);
    if (id === scans.current) refresh();
    scans.choose(id);
  }
  function showOutcome(going: Wire.InstallRow[], after: Wire.SecurityScanPlansInstallPlan, startedAt: number, said: string[], stopped: boolean) {
    const landed = (entry: Wire.InstallRow) =>
      after.rows.some(fresh => fresh.file_name === entry.file_name && fresh.installed_at !== null && fresh.installed_at >= startedAt - 1);
    const done = going.filter(landed);
    const tone = done.length === going.length ? "good" : "bad";
    const failures = [...new Set(said.flatMap(failuresIn))];
    return (
      <>
        {outcomeCard({
          tone,
          title:
            done.length === going.length ? `${plural(done.length, "app")} installed` : `${done.length} of ${plural(going.length, "app")} installed`,
          body: stopped
            ? "The install was stopped before it finished."
            : done.length === going.length
              ? `${done.length === 1 ? "It is" : "They are"} in ${shownPath(after.folder)}.`
              : `${done.length === 0 ? "None" : "The rest"} could not be installed. Nothing was put in place for them.`,
          extra: failures.length > 0 && (
            <ul className="sec-outcome-said">
              {failures.map((text, index) => (
                <li key={index}>{text}</li>
              ))}
            </ul>
          ),
          actions: [
            button({ label: "Back to the plan", glyph: "back", small: true, onclick: () => loadPlan(after.run.run_id) }),
            button({ label: "Done", small: true, tone: "primary", onclick: () => close() }),
          ],
        })}
        <ul className="sec-install-list">
          {going.map((entry, index) => (
            <li key={index} className="sec-install-row done">
              {avatar(entry.name, 34)}
              <span className="sec-install-text">
                <strong>{entry.name}</strong>
                <span>{landed(entry) ? entry.destination : "Not installed"}</span>
              </span>
              {landed(entry) ? pill("Installed", "good") : pill("Not installed", "bad")}
            </li>
          ))}
        </ul>
      </>
    );
  }

  async function install() {
    if (!current || !ready) return;
    const replaced = going.filter(entry => entry.installed_at !== null).length;
    const swaps =
      replaced === 0
        ? ""
        : replaced === 1
          ? " One of them replaces a file that is there now."
          : ` ${replaced} of them replace a file that is there now.`;
    const sure = await confirmAction({
      title: `Install ${plural(going.length, "app")}?`,
      confirm: "Install",
      body: `Each one is downloaded from the copy this scan uploaded, checked against the fingerprint the scan recorded, and put in ${shownPath(current.folder)}.${swaps}`,
    });
    if (!sure || !watched.isOpen()) return;
    const runId = current.run.run_id;
    // One run of the command takes one app or every app it finds fit. So every fit app chosen is one run, and anything less is a run per app.
    const whole = current.whole && going.length === able.length;
    const batches = whole
      ? [{ label: plural(going.length, "app"), runArguments: [...TOKENS, "--all", "--run", runId] }]
      : going.map(entry => ({ label: entry.name, runArguments: [...TOKENS, "--run", runId, entry.name] }));

    stopped.current = false;
    let startedAt: number | null = null;
    const said: string[] = [];
    try {
      for (const [index, batch] of batches.entries()) {
        if (stopped.current) break;
        batchNote(batches.length > 1 ? `${batch.label}, ${index + 1} of ${batches.length}` : "Downloading, checking and putting in place");
        const end = await watched.start({ title: `Install ${batch.label} from a scan`, emoji: "📦", arguments: batch.runArguments });
        startedAt ??= end.startedAt;
        said.push(end.text);
        stopped.current ||= end.stopped;
        if (!watched.isOpen()) {
          const left = batches.length - index - 1;
          if (left > 0)
            toast(
              `${plural(left, "app")} after ${batch.label} ${left === 1 ? "was" : "were"} not started. Open "Install from a scan" again to install the rest.`,
              "info",
            );
          break;
        }
      }
      if (watched.isOpen() && startedAt !== null) {
        batchNote("Checking which apps were installed");
        const after = await readInstallPlan(runId, signal());
        setOutcome(showOutcome(going, after, startedAt, said, stopped.current));
      }
    } catch (err) {
      if (watched.isOpen())
        setOutcome(
          notice({
            glyph: "alert",
            tone: "bad",
            title: "The install could not be completed or checked",
            body: err instanceof Error ? err.message : String(err),
            action: button({ label: "Back to the plan", onclick: () => loadPlan(runId) }),
          }),
        );
    } finally {
      batchNote("");
      markStale();
    }
  }

  const plan = note ? (
    <>
      <RunCard
        title={"Installing " + plural(going.length, "app")}
        onShow={close}
        onStop={() => {
          stopped.current = true;
          watched.stop();
        }}
        note={note}
      />
      <ul className="sec-install-list">
        {going.map(entry => (
          <li key={entry.file_name} className="sec-install-row done">
            {avatar(entry.name, 34)}
            <span className="sec-install-text">
              <strong>{entry.name}</strong>
              <span>{entry.destination}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  ) : (
    outcome ||
    (error ? (
      notice({
        glyph: "alert",
        tone: "bad",
        title: "This scan didn't load",
        body: error.message,
        action: button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh }),
      })
    ) : loading || !current ? (
      skeleton(4, "row")
    ) : (
      <InstallPlan key={scans.current} plan={current} chosen={chosen} onChange={choose} onScanWithUpload={scanWithUpload} />
    ))
  );
  return (
    <>
      <div className="sheet-body">
        {toolHead(PATH, LEDE)}
        <div className="sec-tool">
          {scans.pending ||
            (scans.data?.folder === "" ? (
              notice({
                glyph: "plug",
                title: "Installing from a scan is not available on this system",
                body: "StackOps knows where apps go on Linux, macOS and Windows only.",
              })
            ) : !scans.runs.length ? (
              notice({
                glyph: "clock",
                title: "No scans yet",
                body: "Apps are installed from the cloud copies a scan keeps of the clean ones. Run a scan with uploading on, then come back here.",
                action: button({ label: "Scan with uploading on", glyph: "shield", tone: "primary", onclick: scanWithUpload }),
              })
            ) : (
              <>
                <div inert={!!note}>{part("Scan", <RunPicker runs={scans.runs} picked={scans.current} fit={FIT} onPick={loadPlan} />)}</div>
                {part("What it would install", <div className="sec-tool-holder">{plan}</div>)}
              </>
            ))}
        </div>
      </div>
      <div className="sheet-foot">
        {agentButton(activity, { commands: [PATH] })}
        {everyOption({ tools, sheet: { close }, path: PATH, preset })}
        <span className="tool-problem">{scans.warning}</span>
        {button({
          label: going.length ? "Install " + plural(going.length, "app") : "Install",
          glyph: "download",
          tone: "primary",
          disabled: !ready,
          onclick: install,
        })}
      </div>
    </>
  );
}
