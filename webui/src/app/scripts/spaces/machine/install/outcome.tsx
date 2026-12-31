import { type CurrentState, home } from "../update/words";
import { type InstallTask, banner, bannerText } from "../update/run";
import { formatClock, icon } from "../../../../../scripts/dom";
import { state as app } from "../../../../../scripts/state";
import { button, iconButton, pathChip } from "../../../widgets";
import { restartSteps } from "../update/steps";
import { RESTART_AFTER_INSTALL, checkoutLine } from "./words";

// The words of a run by what it was: a switch between the package and the source folder, or getting the source.
const WORDS = {
  switch: {
    working: (run: Extract<InstallTask, { kind: "switch" }>) =>
      run.target === "package" ? "Installing the released package" : "Installing from the source folder",
    stopped: "The install was stopped",
    failed: "The install stopped with a problem",
  },
  source: {
    working: (run: Extract<InstallTask, { kind: "source" }>) => (run.install ? "Getting the source and installing from it" : "Getting the source"),
    stopped: "Getting the source was stopped",
    failed: "Getting the source stopped with a problem",
  },
};

// How the install changed, from this machine as it was read before and after. `expect` is what the run set out to install. Nothing is
// claimed when the machine could not be read afterwards, or reports something else: a server that cannot see uv's tools reads the copy it
// runs from, which no install changes.
function installedLines(run: Extract<InstallTask, { phase: "done" }>) {
  const { before, after, expect } = run;
  if (!after || after.source !== expect.source || after.origin !== expect.origin) return [];
  if (before.tool && after.source === before.source && after.origin === before.origin) {
    return [
      <p>
        {after.source === "index"
          ? `StackOps was already the released package. It was installed again, and is at ${after.version}.`
          : `StackOps already ran from ${home(after.origin)}. The tool was built again from it.`}
      </p>,
    ];
  }
  const was = !before.tool
    ? ""
    : before.source === "index"
      ? " Before, it was the released package."
      : before.source === "checkout"
        ? ` Before, it ran from ${home(before.origin)}.`
        : "";
  return [
    <p>
      {after.source === "index"
        ? `StackOps is now the released package, version ${after.version}.${was}`
        : `StackOps now runs from ${home(after.origin)}.${was}`}
    </p>,
  ];
}

// How the folder stands after the run, from what the server read there. Nothing when it holds no readable checkout.
function folderLines(run: Extract<InstallTask, { phase: "done" }>) {
  const folder = run.folderAfter;
  const checkout = folder?.kind === "checkout" && folder.checkout?.problem === "" ? folder.checkout : null;
  if (!folder || !checkout) return [];
  return [
    <p>{`${checkoutLine(checkout)}.${checkout.head ? ` Last commit "${checkout.head.title}".` : ""}${folder.usual ? " Update StackOps installs from this folder from now on." : ""}`}</p>,
  ];
}

// What a switch or a download is doing, and once it has ended, what it changed and what is left to do. A run that installed ends with the
// restart, as an update does. One that only got the source ends with where the source is and a way to install from it.
export function installBanner({
  run,
  state,
  onReveal,
  onDismiss,
  onInstallFrom,
}: {
  run: InstallTask;
  state: CurrentState;
  onReveal(): void;
  onDismiss(): void;
  onInstallFrom(path: string): void;
}) {
  const words = WORDS[run.kind];
  const reveal = (label: string) => button({ label, glyph: "terminal", small: true, onclick: onReveal });
  if (run.phase === "running") {
    return banner(
      "working",
      <span className="task-mark">
        <i className="ring" />
      </span>,
      bannerText(
        run.kind === "switch" ? WORDS.switch.working(run) : WORDS.source.working(run),
        <p>
          {app.boot.platform === "Windows"
            ? "It runs in the Activity panel. If it asks for a password or a passphrase, type it there."
            : "It runs in the Activity panel. If it needs your administrator password, a box on this page asks for it. Any other password or passphrase is typed in the panel."}
        </p>,
      ),
      reveal("Show progress"),
    );
  }
  const dismiss = iconButton("close", "Dismiss", onDismiss);
  const finished = <small className="dim">{`Finished at ${formatClock(run.finishedAt)}`}</small>;
  if (run.exitCode !== 0) {
    const body = run.stopped
      ? "Whatever had finished by then stays done. The page shows where things stand now."
      : "The steps after the one that failed did not run. The Activity panel shows which step it was and what it said.";
    return banner(
      run.stopped ? "" : "bad",
      <span className={`task-mark ${run.stopped ? "stopped" : "failed"}`}>{icon(run.stopped ? "stop" : "alert", 22)}</span>,
      bannerText(run.stopped ? words.stopped : words.failed, <p>{body}</p>, ...folderLines(run), finished),
      reveal("Show what happened"),
      dismiss,
    );
  }
  const done = <span className="task-mark done">{icon("check", 22)}</span>;
  if (run.kind === "switch" || run.install) {
    const title =
      run.kind === "source"
        ? "Installed from the folder. Now restart the web UI"
        : run.target === "package"
          ? "The released package is installed. Now restart the web UI"
          : "Installed from the source folder. Now restart the web UI";
    return banner(
      "good",
      done,
      bannerText(title, ...installedLines(run), ...folderLines(run), <p>{RESTART_AFTER_INSTALL}</p>, restartSteps(), finished),
      reveal("Show what happened"),
      dismiss,
    );
  }
  const path = run.folder.path;
  const runsFromIt = state.installed?.source === "checkout" && state.installed.origin === path;
  return banner(
    "good",
    done,
    bannerText(
      run.folder.kind === "checkout" ? "The folder is updated" : "The source is downloaded",
      <div>{pathChip(path)}</div>,
      ...folderLines(run),
      !runsFromIt && <p>StackOps is installed as it was before. Nothing about it changed, so the web UI does not need a restart.</p>,
      finished,
    ),
    !runsFromIt &&
      button({
        label: "Install from it",
        glyph: "sync",
        small: true,
        title: "Opens Get the source for this folder, with the install switched on",
        onclick: () => onInstallFrom(home(path)),
      }),
    reveal("Show what happened"),
    dismiss,
  );
}
