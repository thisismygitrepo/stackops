import { useEffect, useRef, useState, type ReactNode } from "react";
import type * as W from "../../../../api/contracts";
import { asError, HttpError } from "../../../../scripts/state";
import type { AppContext } from "../../context";
import type { PageProps } from "../../Panel";
import { icon, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { explainButton } from "../../explainer/open";
import { backLink } from "../../space_kit";
import { button, notice, skeleton } from "../../widgets";
import { lookForCopy, readGuardState, readTarget } from "./guard/api";
import { Picker } from "./guard/picker";
import { usePlan } from "./guard/plan";
import { actionOf, runGuard } from "./guard/run";
import { Status, type CopyStatus } from "./guard/status";
import { GUARD_HASH, PATHS, PROJECTS_HASH } from "./words";
import { orRestart } from "../../server_restart";
import { toolArrival } from "../arrival";
import { usePageRead } from "../read";
import "../../../styles/projects_guard.css";

const PLACE = {
  title: "Encrypted copies",
  commands: [PATHS.guard],
  about:
    "Keeping a repository as one encrypted file in cloud storage and syncing the two: which repository, which cloud, which side wins, and how the copy is locked.",
  ideas: ["Which side should win for this repository?"],
};
// What stands between this machine and any sync: when it holds, its title, its sentence, and whether the Apps page is the way forward.
const NEEDS: [(state: W.GuardState) => boolean, string, string, boolean][] = [
  [
    state => !state.gpg,
    "GPG is not installed",
    "The copy is encrypted with GPG, so nothing can be synced until it is here. Install it from the Apps page.",
    true,
  ],
  [
    state => state.clouds_problem === "no_rclone",
    "rclone is not installed",
    "rclone carries the copy to the cloud and back. Install it from the Apps page.",
    true,
  ],
  [
    state => state.clouds_problem === "no_clouds",
    "rclone has no cloud account yet",
    "A copy needs a cloud to live in. Add an account by running rclone config in a terminal, then read this page again.",
    false,
  ],
  [state => state.clouds_problem === "unreadable", "The cloud accounts could not be read", "", false],
];
const { open, useArrival } = toolArrival(GUARD_HASH);
export { open };

export function Page({ context }: PageProps) {
  const arrival = useArrival();
  const repo = arrival?.preset.repo;
  return <Guard key={arrival?.index} context={context} initial={repo === "." ? "" : (repo ?? "")} />;
}

function Guard({ context, initial }: { context: AppContext; initial: string }) {
  const { activity, tools } = context;
  const surface = useRef<HTMLDivElement>(null);
  const { data: state, error, loading, refresh } = usePageRead(readGuardState);
  const [picked, setPicked] = useState(initial);
  const [target, setTarget] = useState<W.GuardTarget | null>(null);
  const path = picked || state?.repositories.find(repository => repository.guarded)?.path || "";
  const need = state && NEEDS.find(([matches]) => matches(state));

  useEffect(() => {
    if (!path || !state) {
      setTarget(null);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    void readTarget(path, signal).then(
      result => {
        if (!signal.aborted) setTarget(result);
      },
      cause => {
        if (!signal.aborted)
          setTarget({
            path,
            name: path,
            state: "Missing",
            cloud_from: "none",
            remote_from: "none",
            include_ignored: false,
            changes: "",
            branch: null,
            committed_at: null,
            registered: false,
            guarded: false,
            cloud: "",
            remote_path: "",
            blocked: asError(cause).message,
          });
      },
    );
    return () => controller.abort();
  }, [path, state]);

  return (
    <div ref={surface} className={loading ? "projects-guard loading" : "projects-guard"}>
      <header className="view-head">
        <div className="view-title">
          {backLink(PROJECTS_HASH, "Projects")}
          <h1>Encrypted copies</h1>
          <p>
            Keep a repository as one encrypted file in your cloud storage, and sync the two. It suits a repository that should never sit on a Git
            host.
          </p>
        </div>
        <div className="view-actions">
          {explainButton("repos-guard")}
          {agentButton(activity, PLACE)}
          {button({
            label: "Read again",
            glyph: "refresh",
            title: "Reads the project list, the clouds and the picked repository once more",
            onclick: refresh,
          })}
          {button({
            label: "All options",
            glyph: "sliders",
            title: "The command's own form, with every option it has",
            onclick: () => tools.open(PATHS.guard, { plain: true, preset: target ? { repo: target.path } : {} }),
          })}
        </div>
      </header>
      {error &&
        notice({
          glyph: "alert",
          tone: "bad",
          title: "This page could not be read",
          body: error instanceof HttpError && error.status === 404 ? "The web UI that is running is older than this page" : error.message,
          action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh })),
        })}
      {need && (
        <div className="projects-guard-need">
          {icon("alert", 18)}
          <div>
            <strong>{need[1]}</strong>
            <span>{need[2] || state?.clouds_detail}</span>
          </div>
          {need[3] && (
            <a className="btn small" href="#/apps">
              Open Apps
            </a>
          )}
        </div>
      )}
      {state ? (
        <div className="projects-guard-grid">
          <Picker
            tools={tools}
            state={state}
            picked={target?.path || path}
            surface={surface}
            onPick={next => {
              if (next !== path) {
                setTarget(null);
                setPicked(next);
              }
            }}
          />
          <Inspector
            key={JSON.stringify([path, state.own_key, state.clouds, state.default_cloud])}
            context={context}
            state={state}
            target={target}
            need={need?.[1]}
            refresh={refresh}
          />
        </div>
      ) : (
        !error && skeleton(3, "row")
      )}
    </div>
  );
}

interface InspectorProps {
  context: AppContext;
  state: W.GuardState;
  target: W.GuardTarget | null;
  need?: string;
  refresh: () => Promise<void>;
}

function Inspector({ context, state, target, need, refresh }: InspectorProps) {
  const [selected, setSelected] = useState("");
  const [attempt, look] = useState(0);
  const [result, setResult] = useState<CopyStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, display] = useState<ReactNode>(null);
  const outcomeRef = useRef<HTMLDivElement>(null);
  const cloud = selected || target?.cloud || "";
  const path = target?.remote_path || "";
  const asked = cloud + "\n" + path;
  const copy = result?.asked === asked ? result : null;
  const { form, choices, lock, noCopy } = usePlan(state, target, copy, selected, setSelected);

  useEffect(() => {
    if (!cloud || !path || state.clouds_problem || target?.blocked) return;
    const controller = new AbortController();
    const { signal } = controller;
    setResult({ phase: "looking", asked });
    void lookForCopy(cloud, path, signal).then(
      look => {
        if (!signal.aborted) setResult({ phase: "done", asked, look });
      },
      error => {
        if (!signal.aborted) setResult({ phase: "failed", asked, message: asError(error).message });
      },
    );
    return () => controller.abort();
  }, [cloud, path, asked, attempt, state.clouds_problem, target]);

  const off = !!need || !target || !!target.blocked;
  const action = target ? actionOf({ target, choices }) : { label: "Sync now", risky: false };
  const problem = need
    ? `${need}.`
    : !target
      ? "Pick a repository first."
      : target.blocked
        ? "This folder cannot be given a copy from here."
        : !cloud
          ? "Choose a cloud."
          : target.state === "Missing" && noCopy
            ? "There is nothing to bring back: the cloud holds no copy of it."
            : lock.problem;

  async function run() {
    if (busy || !target || problem) return;
    setBusy(true);
    try {
      if (await runGuard({ context, target, choices, lock, display })) {
        await refresh();
        outcomeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    } catch (cause) {
      toast(asError(cause).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="projects-guard-side">
      <div ref={outcomeRef} className="projects-guard-outcome">
        {outcome}
      </div>
      <Status target={target && { ...target, cloud }} copy={copy} onLook={() => look(n => n + 1)} />
      <div className={off ? "off" : ""} inert={off || busy}>
        {form}
      </div>
      <div className="projects-guard-go">
        <span className="tool-problem">{!busy && target && problem}</span>
        {button({ label: action.label, glyph: "sync", tone: action.risky ? "danger" : "primary", disabled: busy || !!problem, onclick: run })}
      </div>
    </div>
  );
}
