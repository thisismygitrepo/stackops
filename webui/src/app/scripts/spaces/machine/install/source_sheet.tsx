import { useEffect, useState, useMemo, useRef } from "react";
import { Button } from "../../../controls";
import { type CurrentState, readState } from "../update/words";
import { type InstallStep, readDryRun, stepList } from "./dry_run";
import type * as Wire from "../../../../../api/contracts";
import type { AppContext, Preset } from "../../../context";
import { toast } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { showSheet } from "../../../overlays";
import { button, emojiTile, notice, skeleton } from "../../../widgets";
import { confirmInstallFrom } from "./confirm";
import { choiceFrom, choiceTrouble, SourceForm } from "./source_form";
import { Switches, limits } from "./source_switches";
import { type SourceChoice, CLONE_PATH, cloneArguments, readFolder, readPlan, readRefs } from "./words";
import { orRestart } from "../../../server_restart";
import { problemDetails } from "../autostart/problem";

const DRY_RUN_PAUSE_MILLISECONDS = 200;
const NO_REFS: Omit<Wire.RefsView, "checked_at"> = { trouble: "no_answer", default_branch: "", branches: [], tags: [], more_tags: 0 };
type Props = Pick<AppContext, "activity"> & {
  preset: Preset;
  isBusy(): boolean;
  onStart(action: { title: string; folder: Wire.FolderView; install: boolean; arguments: string[] }): void;
};
type Loaded = { state: CurrentState; plan: Wire.MachineInstallPlan };
let shown: Promise<void | undefined> | null = null;

export function openSourceSheet(props: Props) {
  shown ??= showSheet({ label: "Get the StackOps source", wide: true, className: "machine-install-sheet" }, close => (
    <SourceSheet {...props} close={close} />
  )).finally(() => {
    shown = null;
  });
  return shown;
}

function SourceSheet({ close, ...props }: Props & { close(): void }) {
  const [data, setData] = useState<Loaded>();
  const [problem, setProblem] = useState("");
  const [attempt, retry] = useState(0);
  const [refs, setRefs] = useState<typeof NO_REFS | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setProblem("");
    Promise.all([readState(signal), readPlan(signal)]).then(
      ([state, plan]) => {
        if (!signal.aborted) setData({ state, plan });
      },
      (error: unknown) => {
        if (!signal.aborted) setProblem(error instanceof Error ? error.message : String(error));
      },
    );
    readRefs(signal)
      .catch(() => NO_REFS)
      .then(result => {
        if (!signal.aborted) setRefs(result);
      });
    return () => controller.abort();
  }, [attempt]);
  const header = (
    <header className="tool-head">
      {emojiTile("📥", CLONE_PATH, 56)}
      <div>
        <span className="overline">Machine › Update StackOps</span>
        <h1>Get the StackOps source</h1>
        <p>Download the repository into a folder, or work on one that is already there. StackOps can be installed from it in the same go.</p>
      </div>
    </header>
  );
  if (!data)
    return (
      <div className="sheet-body">
        {header}
        <div className="machine-install-content">
          {problem
            ? notice({
                glyph: "alert",
                tone: "bad",
                title: "This machine could not be read",
                body: "StackOps could not find out how it is installed here. Nothing was changed.",
                action: problemDetails(problem, orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: () => retry(attempt + 1) }))),
              })
            : skeleton(4, "row")}
        </div>
      </div>
    );
  return <Source {...props} {...data} refs={refs} header={header} close={close} />;
}

function Source({
  preset,
  activity,
  isBusy,
  onStart,
  state,
  plan,
  refs,
  header,
  close,
}: Props & Loaded & { refs: typeof NO_REFS | null; header: React.ReactNode; close(): void }) {
  const [raw, setRaw] = useState(() => choiceFrom(preset, plan));
  const [proposal, setProposal] = useState<{ choice: SourceChoice; steps?: InstallStep[]; problem?: string }>();
  const [starting, setStarting] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const choice = useMemo(() => {
    const { stopped, blocker } = limits(raw, state, plan);
    return { ...raw, pull: !stopped && raw.pull, install: !blocker && raw.install };
  }, [raw, state, plan]);
  const trouble = choiceTrouble(choice, plan);
  const change = (delta: Partial<SourceChoice>) => setRaw(prev => ({ ...prev, ...delta }));
  const steps = proposal?.choice === choice ? proposal.steps : undefined;
  const problem = proposal?.choice === choice ? proposal.problem : "";
  useEffect(() => {
    if (!choice.folder || trouble) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      readDryRun(cloneArguments(choice, true), controller.signal).then(
        steps => {
          if (!controller.signal.aborted) setProposal({ choice, steps });
        },
        (error: unknown) => {
          if (!controller.signal.aborted) setProposal({ choice, problem: error instanceof Error ? error.message : String(error) });
        },
      );
    }, DRY_RUN_PAUSE_MILLISECONDS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [choice, trouble]);
  const reuses = choice.folder?.kind === "checkout";
  const moves = choice.pull || choice.branch !== "";
  const title = !reuses
    ? choice.install
      ? "Download and install"
      : "Download the source"
    : !choice.install
      ? "Update the folder"
      : moves
        ? "Update and install"
        : "Install from this folder";
  const disabled = starting || isBusy() || !steps?.length;
  async function start() {
    if (disabled || !choice.folder || !steps) return;
    setStarting(true);
    const { signal } = (active.current = new AbortController());
    try {
      const now = await readFolder(choice.folder.path, signal);
      if (signal.aborted) return;
      if (now.kind !== choice.folder.kind) {
        toast("The folder changed while this was open. Check the steps again.", "info");
        change({ folder: now });
        return;
      }
      const runArguments = cloneArguments(choice, false);
      if (choice.install) {
        const state = await readState(signal);
        if (signal.aborted) return;
        const agent = agentButton(
          activity,
          {
            title: "Confirm the install",
            commands: [CLONE_PATH],
            notes: [`The command about to run is \`stackops ${runArguments.join(" ")}\`.`],
            ideas: ["What will this change on my machine?"],
          },
          { small: true },
        );
        if (!(await confirmInstallFrom({ folder: choice.folder, steps, state, plan, ask: agent })) || signal.aborted) return;
      }
      close();
      onStart({ arguments: runArguments, title, folder: choice.folder, install: choice.install });
    } catch (error) {
      if (!signal.aborted) toast(error instanceof Error ? error.message : String(error));
    } finally {
      setStarting(false);
    }
  }
  return (
    <>
      <div className="sheet-body">
        {header}
        <div className="machine-install-content" inert={starting}>
          <SourceForm choice={choice} plan={plan} refs={refs} change={change} />
          <section className="machine-install-section">
            <h3>What to do with it</h3>
            <Switches choice={choice} state={state} plan={plan} change={change} />
          </section>
          <section className="machine-install-section">
            <h3>What it will do</h3>
            <div className="machine-install-dry">
              {trouble ? (
                <p className="machine-install-dry-note">{trouble}</p>
              ) : problem ? (
                notice({ glyph: "alert", tone: "bad", title: "The command would stop at once", body: problem })
              ) : !steps ? (
                skeleton(2, "row")
              ) : !steps.length ? (
                <p className="machine-install-dry-note">
                  Nothing would change, and the folder stays as it is. Pick a branch or tag, bring it up to date, or install StackOps from it.
                </p>
              ) : (
                <>
                  {stepList(steps)}
                  <p className="machine-install-dry-note">This is what the command itself says it would run. Nothing has been changed yet.</p>
                </>
              )}
            </div>
          </section>
        </div>
      </div>
      <div className="sheet-foot">
        {agentButton(activity, {
          title: "Get the StackOps source",
          commands: [CLONE_PATH],
          about: "Where the StackOps repository is downloaded into a folder, or a folder that already holds it is moved to another branch, brought up to date, or installed from.",
        })}
        <span className="spacer" />
        <span className="machine-install-foot-note">{isBusy() && "A task from this page is still running."}</span>
        <Button primary glyph="download" disabled={disabled} onClick={start}>
          {title}
        </Button>
      </div>
    </>
  );
}
