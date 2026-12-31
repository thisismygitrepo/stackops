import { Children, useState } from "react";
import { asError } from "../../../../../scripts/state";
import type * as W from "../../../../../api/contracts";
import type { Activity } from "../../../activity";
import { icon, toast } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { button, skeleton } from "../../../widgets";
import { plural } from "../../../words";
import { dirtyCount, home } from "../../machine/update/words";
import { confirmPublish } from "./release_confirm";
import type { Runner, RunResult } from "./run";
import { RELEASE_TOOL, describeVersion, partAddress } from "./words";
import { readFailure } from "../kit";
import { restartOffer } from "../../../server_restart";
import type { Bench } from "../maintain";

const KEY = "release";
const PATH = RELEASE_TOOL.join(" ");

// Why the release cannot be pushed as the folder stands, each with the way out. The command checks the same things, after a fetch of its own.
export function publishBlockers(state: W.BenchState, plan: W.ReleasePlan) {
  const { checkout } = state;
  if (!checkout) return ["There is no checkout to publish."];
  const dirty = dirtyCount(checkout);
  const many = (count: number) => (count === 1 ? "is" : "are");
  return [
    checkout.branch !== plan.branch &&
      `${checkout.branch ? `The folder is on ${checkout.branch}` : "No branch is checked out"}. A release is only pushed from ${plan.branch}.`,
    dirty > 0 &&
      `${plural(dirty, "file")} ${many(dirty)} not committed: ${[checkout.changed > 0 && plural(checkout.changed, "changed file"), checkout.untracked > 0 && plural(checkout.untracked, "new file")].filter(Boolean).join(" and ")}. Commit or remove them first, since the release commit may hold nothing but the version.`,
    checkout.ahead > 0 &&
      `${plural(checkout.ahead, "commit")} of yours ${many(checkout.ahead)} not pushed. Push first: the folder has to stand exactly where ${plan.branch} stands online.`,
    checkout.behind > 0 && `${plural(checkout.behind, "commit")} online ${many(checkout.behind)} missing from this folder. Pull first.`,
    !plan.origin_is_repository && `This folder's origin is not ${plan.repository}, the only place a release is pushed to.`,
    plan.tag_taken && `The tag ${plan.tag} already exists in this folder. Look at that release before you make another.`,
  ].filter(text => typeof text === "string");
}

// What the command does, in the order it does it, with the files it rewrites listed under the step that rewrites them.
export function releaseSteps(state: W.BenchState, plan: W.ReleasePlan) {
  const edited = plan.files.filter(file => file.by === "edit");
  const places = edited.reduce((total, file) => total + file.places, 0);
  return [
    {
      title: `Sets the version to ${plan.next_version}`,
      detail: `In pyproject.toml and uv.lock. ${plan.version} becomes ${plan.next_version}, ${describeVersion(plan.next_version)}.`,
    },
    {
      title: edited.length > 0 ? `Rewrites the version in ${plural(edited.length, "more file")}` : "Finds no other file that carries the version",
      detail:
        edited.length > 0
          ? `${plural(places, "line")} in all: where a script installs "stackops>=${plan.version}" and where the code keeps the version as a constant.`
          : "",
      files: edited,
    },
    { title: "Brings the folder's packages in line", detail: `Runs uv sync in ${home(state.folder)}, which updates the folder's own .venv.` },
    {
      title: "Installs the stackops tool again from the folder",
      detail: `So that stackops in a terminal reports ${plan.next_version}. This web UI keeps running what it loaded until it is restarted.`,
    },
  ];
}

// Release: what the command would change, read before anything runs, then the bump as the one main button and publishing as a step of its
// own that asks first. Publishing is the same command with its switch, so it is not something done after a bump: it does the bump and pushes it.
export function Release({ activity, runner, refresh, data }: { activity: Activity; runner: Runner; refresh: () => Promise<Bench>; data: Bench }) {
  const [checking, setChecking] = useState(false);
  const snapshot = (state: W.BenchState) => ({
    version: state.version,
    head: state.checkout?.head?.sha ?? "",
    dirty: state.checkout ? dirtyCount(state.checkout) : 0,
  });
  function tell(before: ReturnType<typeof snapshot>, after: ReturnType<typeof snapshot>, run: RunResult) {
    if (after.version === before.version) return `The version is still ${after.version}.`;
    const kept =
      after.head !== before.head
        ? "The release was committed and pushed."
        : `${plural(after.dirty, "file")} now wait${after.dirty === 1 ? "s" : ""} to be committed.`;
    return `The version went from ${before.version} to ${after.version}. ${kept}${run.exitCode === 0 ? " The tool was installed again, and the web UI runs it after a restart." : ""}`;
  }

  async function release(publish: boolean) {
    if (runner.busy || checking) return;
    setChecking(true);
    try {
      // What the person agrees to is read at this moment, not when the view was drawn: the folder changes while it is open.
      const now = await refresh();
      if (!now.state?.releasable || !now.release || now.release.problem) return;
      if (publish) {
        if (publishBlockers(now.state, now.release).length > 0) return;
        const ask = agentButton(
          activity,
          {
            title: "Publish a release",
            commands: [PATH],
            notes: [`The command about to run is \`stackops ${PATH} --publish\`.`],
            ideas: ["What exactly gets pushed, and where?"],
          },
          { small: true },
        );
        if (!(await confirmPublish({ state: now.state, plan: now.release, steps: releaseSteps(now.state, now.release), ask }))) return;
      }
      await runner.start({
        key: KEY,
        title: publish ? `Publish ${now.release.next_version}` : `Bump to ${now.release.next_version}`,
        emoji: "🚢",
        arguments: [...RELEASE_TOOL, ...(publish ? ["--publish"] : [])],
        interactive: true,
        running: publish ? `Publishing ${now.release.next_version}` : `Bumping the version to ${now.release.next_version}`,
        before: snapshot(now.state),
        tell,
        changed: (before, after) => before.version !== after.version,
        after: async () => {
          const { state } = await refresh();
          return state ? snapshot(state) : null;
        },
      });
    } catch (cause) {
      const error = asError(cause);
      toast(error.message);
    } finally {
      setChecking(false);
    }
  }

  function stepList(steps: ReturnType<typeof releaseSteps>) {
    return (
      <ol className="stackops-maintain-steps">
        {steps.map((step, index: number) => (
          <li key={step.title}>
            <i>{String(index + 1)}</i>
            <div>
              <strong>{step.title}</strong>
              {step.detail && <p>{step.detail}</p>}
              {step.files && step.files.length > 0 && (
                <details className="fold stackops-maintain-files">
                  <summary>
                    {icon("chevron", 13)}
                    {`The ${plural(step.files.length, "file")}`}
                  </summary>
                  <ul>
                    {step.files.map(file => (
                      <li key={file.path}>
                        <code>{file.path}</code>
                        <small className="dim">{plural(file.places, "line")}</small>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </li>
        ))}
      </ol>
    );
  }

  function content() {
    const { state, release: plan, failures } = data;
    if (failures.release)
      return readFailure({
        title: "The release could not be read",
        body: "The server did not say what a release would change in the source folder.",
        raw: failures.release,
        retry: refresh,
      });
    if (!state?.checkout || !plan) return skeleton(3, "row");
    const busy = runner.busy || checking;
    const last = runner.current;
    const installed = last?.key === KEY && last.phase === "done" && last.exitCode === 0 && last.changed;
    const offered = state.releasable && !plan.problem;
    const why = !state.releasable
      ? `The release command is only there for a folder that is the top of its own git repository and holds StackOps. ${home(state.folder)} is not, so the command line does not have it either.`
      : plan.problem && `No next version can be worked out. ${plan.problem}`;
    const pending = state.committed_version && state.committed_version !== state.version;
    const blockers = offered ? publishBlockers(state, plan) : [];
    const dirty = dirtyCount(state.checkout);
    // The files a release carries that are older than the code they are built from. The architecture graph is not one: git ignores it.
    const stale = (data.files?.tools ?? []).filter(tool => tool.id !== "graph" && tool.standing !== "current").length;
    const bump = button({
      label: pending ? `Bump again, to ${plan.next_version}` : `Bump to ${plan.next_version || "the next version"}`,
      glyph: "up",
      tone: pending ? "plain" : "primary",
      disabled: !offered || busy,
      onclick: () => release(false),
    });
    const publish = button({
      label: `Publish ${plan.next_version}`,
      glyph: "share",
      tone: "danger",
      disabled: !offered || busy || !!blockers.length,
      onclick: () => release(true),
    });
    return Children.toArray([
      installed && (
        <p className="stackops-maintain-after">
          {icon("power", 15)}
          <span>The web UI runs the new version after a restart.</span>
          {restartOffer("StackOps was installed again after this web UI server started.")}
        </p>
      ),
      why && (
        <div className="stackops-maintain-reason">
          {icon("alert", 18)}
          <div>
            <strong>A release cannot be made from here</strong>
            <p>{why}</p>
          </div>
        </div>
      ),
      pending && (
        <div className="stackops-maintain-reason">
          {icon("alert", 18)}
          <div>
            <strong>{`${state.version} is in the folder, not committed`}</strong>
            <p>{`A bump was already run and its files are waiting. Commit and push them yourself. Publishing from here wants a folder with nothing waiting, and it would move on to ${plan.next_version}.`}</p>
          </div>
        </div>
      ),
      offered && stale > 0 && (
        <p className="stackops-maintain-caution">
          {icon("info", 15)}
          <span>
            {`${plural(stale, "generated file")} ${stale === 1 ? "is" : "are"} older than the code ${stale === 1 ? "it is" : "they are"} built from, and a release ships ${stale === 1 ? "it" : "them"} as ${stale === 1 ? "it is" : "they are"}. `}
            <a className="link" href={partAddress("files")}>
              Look at the generated files
            </a>
          </span>
        </p>
      ),
      offered && (
        <div className="stackops-maintain-release-grid">
          <div className="stackops-maintain-card">
            <h4>What a release changes</h4>
            {stepList(releaseSteps(state, plan))}
          </div>
          <div className="stackops-maintain-acts">
            <div className="stackops-maintain-card stackops-maintain-act">
              <h4>Bump the version</h4>
              <p>{`Does those four steps and stops. The ${plural(plan.files.length, "file")} it rewrites stay in the folder for you to look over and commit. Nothing is committed and nothing is pushed.`}</p>
              {dirty > 0 && !pending && (
                <p className="stackops-maintain-caution">
                  {icon("info", 15)}
                  <span>{`${plural(dirty, "file")} in the folder ${dirty === 1 ? "is" : "are"} not committed. The bump's files join ${dirty === 1 ? "it" : "them"}.`}</span>
                </p>
              )}
              {bump}
            </div>
            <div className={`stackops-maintain-card stackops-maintain-publish${blockers.length > 0 ? " blocked" : ""}`}>
              <h4>
                <span>Publish it</span>
                <span className="pill bad">Commits and pushes</span>
              </h4>
              <p>{`Does the same bump, commits those files as "${plan.commit_title}", tags the commit ${plan.tag}, and pushes ${plan.branch} and the tag to ${plan.repository}. The workflow there puts the release on PyPI. Nothing on this page takes a push back. It asks once more before it starts.`}</p>
              {blockers.length > 0 && (
                <div className="stackops-maintain-blockers">
                  <strong>It cannot be published as the folder stands</strong>
                  <ul>
                    {blockers.map(text => (
                      <li key={text}>
                        {icon("alert", 14)}
                        <span>{text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {publish}
            </div>
          </div>
        </div>
      ),
    ]);
  }

  return (
    <section className="stackops-maintain-section" id="stackops-maintain-release">
      <div className="stackops-maintain-release-body">{content()}</div>
    </section>
  );
}
