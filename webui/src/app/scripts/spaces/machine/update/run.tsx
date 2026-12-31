import { Children, useState } from "react";
import { type CurrentState, type UpdateOptions, RESTART_LEDE, dirtyCount, home, shortId } from "./words";
import type { Lane } from "../install/words";
import type * as Wire from "../../../../../api/contracts";
import { formatClock, icon } from "../../../../../scripts/dom";
import { state as app } from "../../../../../scripts/state";
import { showDialog } from "../../../overlays";
import { button, glyphTile, iconButton } from "../../../widgets";
import { plural } from "../../../words";
import { developerEffects, restartSteps } from "./steps";

// What a finished run is compared against to say what it changed.
// `source` and `origin` say where the copy came from and `tool` that it is one of uv's tools, for a run that changes that (install/outcome.ts).
export const snapshot = (state: CurrentState) => ({
  version: state.installed?.version ?? state.started_version,
  head: state.checkout?.head?.sha ?? "",
  source: state.installed?.source ?? "",
  origin: state.installed?.origin ?? "",
  tool: Boolean(state.installed?.uv_tool),
});

type Snapshot = ReturnType<typeof snapshot>;
type Expected = Pick<Wire.InstallView, "origin" | "source">;
type Operation =
  | { kind: "update" }
  | { kind: "switch"; target: Lane; expect: Expected }
  | { kind: "source"; folder: Wire.FolderView; install: boolean; expect: Expected };
export type ActionTask = Operation & {
  title: string;
  emoji: string;
  arguments: string[];
  settle?(): Promise<{ folderAfter: Wire.FolderView | null }>;
};
type Task = Operation & { id: string; before: Snapshot };
export type RunningTask = Task & { phase: "running" };
export type CompletedTask = Task & {
  phase: "done";
  after: Snapshot | null;
  exitCode: number | null;
  stopped: boolean;
  finishedAt: number;
  folderAfter?: Wire.FolderView | null;
};
export type UpdateTask = Extract<RunningTask | CompletedTask, { kind: "update" }>;
export type InstallTask = Exclude<RunningTask | CompletedTask, UpdateTask>;

// The last stop before an update that deletes settings or publishes commits: what exactly goes, by name and by number, as it stands at this
// moment. Resolves to true only on an explicit yes. Committing and pushing also takes a tick, since it cannot be taken back from here.
type ConfirmProps = { state: CurrentState; effects: Wire.UpdateEffects | null; options: UpdateOptions; ask: React.ReactNode };
export function confirmUpdate(props: ConfirmProps) {
  return showDialog<boolean>({ label: "Confirm the update", size: "machine-update-confirm" }, close => <Confirm {...props} close={close} />);
}

function Confirm({ close, state, effects, options, ask }: ConfirmProps & { close(value: boolean): void }) {
  const [agreed, setAgreed] = useState(false);
  const publishes = options.developer && state.route === "checkout";
  const go = (
    <button className="btn danger" type="button" disabled={publishes && !agreed} onClick={() => close(true)}>
      {icon("download")}
      <span>{publishes ? "Commit, push and update" : "Replace and update"}</span>
    </button>
  );
  const agree = <input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} />;
  const parts = [];
  if (publishes && state.route === "checkout") {
    const { checkout } = state;
    const dirty = dirtyCount(checkout);
    parts.push(
      <section>
        <h3>
          {icon("branch", 15)}
          {`In ${home(checkout.path)}, before anything is updated`}
        </h3>
        <ol>
          {developerEffects(state).map(text => (
            <li key={text}>{text}</li>
          ))}
        </ol>
        {dirty > 0 && (
          <ul className="machine-update-files">
            {checkout.names.map(name => (
              <li key={name}>{name}</li>
            ))}
            {dirty > checkout.names.length && <li className="more">{`and ${plural(dirty - checkout.names.length, "more file")}`}</li>}
          </ul>
        )}
      </section>,
    );
  }
  if (options.settings) {
    const present = effects?.settings?.present ?? [];
    parts.push(
      <section>
        <h3>{icon("sliders", 15)}After the update, to your app settings</h3>
        <p>
          {present.length > 0
            ? `Deletes the settings you have for ${plural(present.length, "program")} and puts the packaged ones in their place. No copy of yours is kept.`
            : "Puts the packaged settings in place for every program StackOps ships them for. Where you have a settings file of your own, it is deleted first and no copy is kept."}
        </p>
        {present.length > 0 && (
          <div className="machine-update-names">
            {present.map(name => (
              <span key={name}>{name}</span>
            ))}
          </div>
        )}
      </section>,
    );
  }
  return (
    <>
      <header className="machine-update-confirm-head">
        {glyphTile("alert", 350, 46)}
        <div>
          <h2>{publishes ? "Commit, push, then update?" : "Replace your app settings?"}</h2>
          <p>This is what the update does besides installing the new version. It starts as soon as you confirm.</p>
        </div>
      </header>
      <div className="machine-update-confirm-parts">{Children.toArray(parts)}</div>
      {publishes && (
        <label className="machine-update-ack">
          {agree}
          <span>I want these changes committed and pushed.</span>
        </label>
      )}
      <div className="dialog-actions">
        {ask}
        {button({ label: "Go back", onclick: () => close(false) })}
        {go}
      </div>
    </>
  );
}

// What a finished run changed, from this machine as it was read before and after. Empty when it could not be read afterwards.
function changeLine(run: CompletedTask, state: CurrentState) {
  if (!run.after) return "";
  const head = state.checkout?.head;
  if (run.after.version !== run.before.version) return `StackOps went from ${run.before.version} to ${run.after.version}. `;
  if (run.after.head !== run.before.head && head) return `The source folder moved on to "${head.title}", commit ${shortId(head.sha)}. `;
  return state.route === "checkout"
    ? "No new commits came in. The tool was still built again from the source folder. "
    : `StackOps was already at ${run.after.version}. uv and the packages StackOps uses were still brought up to date. `;
}

export const banner = (tone: string, mark: React.ReactNode, ...content: (React.ReactNode | React.ReactNode[])[]) => (
  <section className={`machine-update-banner ${tone}`}>
    {mark}
    {Children.toArray(content)}
  </section>
);
export const bannerText = (title: string, ...body: (React.ReactNode | React.ReactNode[])[]) => (
  <div className="machine-update-banner-text">
    <h2>{title}</h2>
    {Children.toArray(body)}
  </div>
);

// What an update is doing, and once it has ended, what it changed and what is left to do. With no run of this page's own, it still speaks up
// when the server reports that StackOps was installed again after this web UI started.
export function runBanner({ run, state, onReveal, onDismiss }: { run: UpdateTask | null; state: CurrentState; onReveal(): void; onDismiss(): void }) {
  if (!run) {
    if (!state.restart_needed) return null;
    return banner(
      "warn",
      <span className="task-mark stopped">{icon("power", 22)}</span>,
      bannerText("StackOps was installed again after this web UI started", <p>{RESTART_LEDE}</p>, restartSteps()),
    );
  }
  const reveal = (label: string) => button({ label, glyph: "terminal", small: true, onclick: onReveal });
  if (run.phase === "running") {
    return banner(
      "working",
      <span className="task-mark">
        <i className="ring" />
      </span>,
      bannerText(
        "Updating StackOps",
        <p>
          {app.boot.platform === "Windows"
            ? "It runs in the Activity panel. If it asks for a password, type it there."
            : "It runs in the Activity panel. If it needs your administrator password, a box on this page asks for it. Any other password is typed in the panel."}
        </p>,
      ),
      reveal("Show progress"),
    );
  }
  const dismiss = iconButton("close", "Dismiss", onDismiss);
  const finished = <small className="dim">{`Finished at ${formatClock(run.finishedAt)}`}</small>;
  if (run.exitCode === 0) {
    return banner(
      "good",
      <span className="task-mark done">{icon("check", 22)}</span>,
      bannerText("Updated. Now restart the web UI", <p>{`${changeLine(run, state)}${RESTART_LEDE}`}</p>, restartSteps(), finished),
      reveal("Show what happened"),
      dismiss,
    );
  }
  const title = run.stopped ? "The update was stopped" : "The update stopped with a problem";
  const body = run.stopped
    ? "Whatever had finished by then stays done. The page shows where things stand now."
    : "The steps after the one that failed did not run. The Activity panel shows which step it was and what it said.";
  return banner(
    run.stopped ? "" : "bad",
    <span className={`task-mark ${run.stopped ? "stopped" : "failed"}`}>{icon(run.stopped ? "stop" : "alert", 22)}</span>,
    bannerText(title, <p>{body}</p>, finished),
    reveal("Show what happened"),
    dismiss,
  );
}
