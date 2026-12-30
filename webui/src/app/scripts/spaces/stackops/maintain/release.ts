import { asError } from "../../../../../scripts/state";
import type * as W from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import type { Activity } from "../../../activity";
import { h, icon, toast } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { button, notice, skeleton } from "../../../widgets";
import { plural } from "../../../words";
import { dirtyCount, home } from "../../machine/update/words";
import { confirmPublish } from "./release_confirm";
import { runStrip, type Runner, type RunResult } from "./run";
import { RELEASE_TOOL, describeVersion, sectionTitle } from "./words";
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
    checkout.branch !== plan.branch && `${checkout.branch ? `The folder is on ${checkout.branch}` : "No branch is checked out"}. A release is only pushed from ${plan.branch}.`,
    dirty > 0 && `${plural(dirty, "file")} ${many(dirty)} not committed: ${[checkout.changed > 0 && plural(checkout.changed, "changed file"), checkout.untracked > 0 && plural(checkout.untracked, "new file")].filter(Boolean).join(" and ")}. Commit or remove them first, since the release commit may hold nothing but the version.`,
    checkout.ahead > 0 && `${plural(checkout.ahead, "commit")} of yours ${many(checkout.ahead)} not pushed. Push first: the folder has to stand exactly where ${plan.branch} stands online.`,
    checkout.behind > 0 && `${plural(checkout.behind, "commit")} online ${many(checkout.behind)} missing from this folder. Pull first.`,
    !plan.origin_is_repository && `This folder's origin is not ${plan.repository}, the only place a release is pushed to.`,
    plan.tag_taken && `The tag ${plan.tag} already exists in this folder. Look at that release before you make another.`,
  ].filter(text => typeof text === "string");
}

// What the command does, in the order it does it, with the files it rewrites listed under the step that rewrites them.
export function releaseSteps(state: W.BenchState, plan: W.ReleasePlan) {
  const edited = plan.files.filter((file) => file.by === "edit");
  const places = edited.reduce((total, file) => total + file.places, 0);
  return [
    { title: `Sets the version to ${plan.next_version}`, detail: `In pyproject.toml and uv.lock. ${plan.version} becomes ${plan.next_version}, ${describeVersion(plan.next_version)}.` },
    {
      title: edited.length > 0 ? `Rewrites the version in ${plural(edited.length, "more file")}` : "Finds no other file that carries the version",
      detail: edited.length > 0 ? `${plural(places, "line")} in all: where a script installs "stackops>=${plan.version}" and where the code keeps the version as a constant.` : "",
      files: edited,
    },
    { title: "Brings the folder's packages in line", detail: `Runs uv sync in ${home(state.folder)}, which updates the folder's own .venv.` },
    { title: "Installs the stackops tool again from the folder", detail: `So that stackops in a terminal reports ${plan.next_version}. This web UI keeps running what it loaded until it is restarted.` },
  ];
}

// Release: what the command would change, read before anything runs, then the bump as one button and publishing as a step of its own that
// asks first. Publishing is the same command with its switch, so it is not something done after a bump: it does the bump and pushes it.
export function createRelease({ activity, tools, runner, refresh, read }: { activity: Activity; tools: AppContext["tools"]; runner: Runner; refresh: () => Promise<Bench>; read: () => Bench }) {
  const body = h("div", { class: "stackops-maintain-release-body" }, skeleton(3, "row"));
  const element = h(
    "section",
    { class: "stackops-maintain-section", id: "stackops-maintain-release" },
    sectionTitle("Release", "Give StackOps its next version number. Publishing it is the second button, and it asks before it pushes.", button({ label: "All options", glyph: "sliders", small: true, tone: "ghost", title: "The release command's own form", onclick: () => tools.open(PATH, { plain: true }) })),
    body,
  );

  const snapshot = (state: W.BenchState) => ({ version: state.version, head: state.checkout?.head?.sha ?? "", dirty: state.checkout ? dirtyCount(state.checkout) : 0 });
  function tell(before: ReturnType<typeof snapshot>, after: ReturnType<typeof snapshot>, run: RunResult) {
    if (after.version === before.version) return `The version is still ${after.version}.`;
    const kept = after.head !== before.head ? "The release was committed and pushed." : `${plural(after.dirty, "file")} now wait${after.dirty === 1 ? "s" : ""} to be committed.`;
    return `The version went from ${before.version} to ${after.version}. ${kept}${run.exitCode === 0 ? " The tool was installed again, and the web UI runs it after a restart." : ""}`;
  }

  async function release(publish: boolean) {
    if (runner.busy()) return;
    try {
      // What the person agrees to is read at this moment, not when the view was drawn: the folder changes while it is open.
      const now = await refresh();
      if (!now.state?.releasable || !now.release || now.release.problem) return;
      if (publish) {
        if (publishBlockers(now.state, now.release).length > 0) return;
        const ask = agentButton(activity, { title: "Publish a release", commands: [PATH], notes: [`The command about to run is \`stackops ${PATH} --publish\`.`], ideas: ["What exactly gets pushed, and where?"] }, { small: true });
        if (!(await confirmPublish({ state: now.state, plan: now.release, steps: releaseSteps(now.state, now.release), ask }))) return;
      }
      await runner.start({
        key: KEY, title: publish ? `Publish ${now.release.next_version}` : `Bump to ${now.release.next_version}`, emoji: "🚢", arguments: [...RELEASE_TOOL, ...(publish ? ["--publish"] : [])], interactive: true,
        running: publish ? `Publishing ${now.release.next_version}` : `Bumping the version to ${now.release.next_version}`,
        before: snapshot(now.state), tell, changed: (before, after) => before.version !== after.version,
        after: async () => {
          const { state } = await refresh();
          return state ? snapshot(state) : null;
        },
      });
    } catch (cause) {
      const error = asError(cause);
      toast(error.message);
    }
  }

  function stepList(steps: ReturnType<typeof releaseSteps>) {
    return h(
      "ol",
      { class: "stackops-maintain-steps" },
      steps.map((step, index: number) =>
        h(
          "li",
          {},
          h("i", { text: String(index + 1) }),
          h(
            "div",
            {},
            h("strong", { text: step.title }),
            step.detail && h("p", { text: step.detail }),
            step.files && step.files.length > 0 &&
              h(
                "details",
                { class: "fold stackops-maintain-files" },
                h("summary", {}, icon("chevron", 13), `The ${plural(step.files.length, "file")}`),
                h("ul", {}, step.files.map((file) => h("li", {}, h("code", { text: file.path }), h("small", { class: "dim", text: plural(file.places, "line") })))),
              ),
          ),
        ),
      ),
    );
  }

  function paint() {
    const { state, release: plan, failures } = read();
    if (failures.release) return body.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "The release could not be read", body: failures.release, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh }) }));
    if (!state?.checkout || !plan) return body.replaceChildren(...skeleton(3, "row"));
    const busy = runner.busy();
    const strip = runStrip(runner, KEY);
    const last = runner.current();
    const installed = last?.key === KEY && last.phase === "done" && last.exitCode === 0 && last.changed;
    const offered = state.releasable && !plan.problem;
    const why = !state.releasable
      ? `The release command is only there for a folder that is the top of its own git repository and holds StackOps. ${home(state.folder)} is not, so the command line does not have it either.`
      : plan.problem && `No next version can be worked out. ${plan.problem}`;
    const pending = state.committed_version && state.committed_version !== state.version;
    const blockers = offered ? publishBlockers(state, plan) : [];
    const dirty = dirtyCount(state.checkout);
    const bump = button({ label: pending ? `Bump again, to ${plan.next_version}` : `Bump to ${plan.next_version || "the next version"}`, glyph: "up", tone: pending ? "plain" : "primary", onclick: () => release(false) });
    bump.disabled = !offered || busy;
    const publish = button({ label: "Bump, commit and push", glyph: "share", tone: "danger", onclick: () => release(true) });
    publish.disabled = !offered || busy || blockers.length > 0;
    body.replaceChildren(
      ...[
        strip,
        installed && h("p", { class: "stackops-maintain-after" }, icon("power", 15), h("span", { text: "The web UI runs the new version after a restart." }), restartOffer("StackOps was installed again after this web UI server started.")),
        why && h("div", { class: "stackops-maintain-reason" }, icon("alert", 18), h("div", {}, h("strong", { text: "A release cannot be made from here" }), h("p", { text: why }))),
        pending && h("div", { class: "stackops-maintain-reason" }, icon("alert", 18), h("div", {}, h("strong", { text: `${state.version} is in the folder, not committed` }), h("p", { text: `A bump was already run and its files are waiting. Commit and push them yourself. Publishing from here wants a folder with nothing waiting, and it would move on to ${plan.next_version}.` }))),
        offered &&
          h(
            "div",
            { class: "stackops-maintain-release-grid" },
            h("div", { class: "stackops-maintain-card" }, h("h4", { text: "What a release changes" }), stepList(releaseSteps(state, plan))),
            h(
              "div",
              { class: "stackops-maintain-acts" },
              h(
                "div",
                { class: "stackops-maintain-card stackops-maintain-act" },
                h("h4", { text: "Bump the version" }),
                h("p", { text: `Does the four steps and stops. The ${plural(plan.files.length, "file")} it rewrites stay in the folder for you to look over and commit. Nothing is committed and nothing is pushed.` }),
                dirty > 0 && !pending && h("p", { class: "stackops-maintain-caution" }, icon("info", 15), h("span", { text: `${plural(dirty, "file")} in the folder ${dirty === 1 ? "is" : "are"} not committed. The bump's files join ${dirty === 1 ? "it" : "them"}.` })),
                bump,
              ),
              h(
                "div",
                { class: `stackops-maintain-card stackops-maintain-publish${blockers.length > 0 ? " blocked" : ""}` },
                h("h4", {}, h("span", { text: `Publish ${plan.next_version}` }), h("span", { class: "pill bad", text: "Commits and pushes" })),
                h("p", { text: `Does the same bump, commits those files as "${plan.commit_title}", tags the commit ${plan.tag}, and pushes ${plan.branch} and the tag to ${plan.repository}. The workflow there puts the release on PyPI. Nothing on this page takes a push back.` }),
                blockers.length > 0 && h("div", { class: "stackops-maintain-blockers" }, h("strong", { text: "It cannot be published as the folder stands" }), h("ul", {}, blockers.map((text: string) => h("li", {}, icon("alert", 14), h("span", { text }))))),
                publish,
              ),
            ),
          ),
      ].filter(node => !!node),
    );
  }

  return { element, paint };
}
