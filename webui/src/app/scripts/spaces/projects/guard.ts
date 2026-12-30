import type * as W from "../../../../api/contracts";
import { asError, HttpError } from "../../../../scripts/state";
import type { AppContext, Preset } from "../../context";
import { h, icon } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { staleKeeper } from "../../data";
import { explainButton } from "../../explainer/open";
import { backLink } from "../../space_kit";
import { button, notice, skeleton } from "../../widgets";
import { lookForCopy, readGuardState, readTarget } from "./guard/api";
import { createPicker } from "./guard/picker";
import { createPlan } from "./guard/plan";
import { actionOf, runGuard } from "./guard/run";
import { createStatus, type CopyStatus } from "./guard/status";
import { GUARD_HASH, PATHS, PROJECTS_HASH } from "./words";
import { orRestart } from "../../server_restart";


import "../../../styles/projects_guard.css";

const PLACE = {
  title: "Encrypted copies", commands: [PATHS.guard],
  about: "Keeping a repository as one encrypted file in cloud storage and syncing the two: which repository, which cloud, which side wins, and how the copy is locked.",
  ideas: ["Which side should win for this repository?"],
};
// What stands between this machine and any sync: when it holds, its title, its sentence, and whether the Apps page is the way forward.
const NEEDS: [(state: W.GuardState) => boolean, string, string, boolean][] = [
  [(state) => !state.gpg, "GPG is not installed", "The copy is encrypted with GPG, so nothing can be synced until it is here. Install it from the Apps page.", true],
  [(state) => state.clouds_problem === "no_rclone", "rclone is not installed", "rclone carries the copy to the cloud and back. Install it from the Apps page.", true],
  [(state) => state.clouds_problem === "no_clouds", "rclone has no cloud account yet", "A copy needs a cloud to live in. Add an account by running rclone config in a terminal, then read this page again.", false],
  [(state) => state.clouds_problem === "unreadable", "The cloud accounts could not be read", "", false],
];
let page: ReturnType<typeof createGuardPage> | null = null;
let arrival: Preset = {};

// Encrypted copies is a page and not a sheet: the registered repositories are there to pick from, the picked one shows where it stands, and
// the outcome of a sync stays under the eye while the next one is set up. What whoever opened it filled in comes by the command's names.
export function open(_context: AppContext, { preset }: { preset: Preset }) {
  if (page) page.adopt(preset ?? {});
  else arrival = preset ?? {};
  location.hash = GUARD_HASH;
}

export function createPart(context: AppContext) {
  page ??= createGuardPage(context, arrival);
  return page;
}

function createGuardPage(context: AppContext, given: Preset) {
  const { activity, tools } = context;
  let state: W.GuardState | null = null;
  let failure = "";
  let picked = typeof given.repo === "string" && given.repo !== "." ? given.repo : "";
  let target: W.GuardTarget | null = null;
  let copy: CopyStatus | null = null;
  let plan: ReturnType<typeof createPlan> | null = null;
  let planFor = "";
  let busy = false;
  let ticket = 0;

  const picker = createPicker({ tools, onPick: (path: string) => pick(path) });
  const status = createStatus({ onLook: () => look() });
  const needs = h("div");
  const outcome = h("div", { class: "projects-guard-outcome" });
  const planHolder = h("div", {}, skeleton(2, "row"));
  const problem = h("span", { class: "tool-problem" });
  const go = button({ label: "Sync now", glyph: "sync", tone: "primary", onclick: () => run() });
  const again = button({ label: "Read again", glyph: "refresh", title: "Reads the project list, the clouds and the picked repository once more", onclick: () => load() });
  const element = h(
    "div",
    { class: "projects-guard", hidden: true },
    h(
      "header",
      { class: "view-head" },
      h("div", { class: "view-title" }, backLink(PROJECTS_HASH, "Projects"), h("h1", { text: "Encrypted copies" }), h("p", { text: "Keep a repository as one encrypted file in your cloud storage, and sync the two. It suits a repository that should never sit on a Git host." })),
      h("div", { class: "view-actions" }, explainButton("repos-guard"), agentButton(activity, PLACE), again, button({ label: "All options", glyph: "sliders", title: "The command's own form, with every option it has", onclick: () => tools.open(PATHS.guard, { plain: true, preset: target ? { repo: target.path } : {} }) })),
    ),
    needs,
    h("div", { class: "projects-guard-grid" }, picker.element, h("div", { class: "projects-guard-side" }, outcome, status.element, planHolder, h("div", { class: "projects-guard-go" }, problem, go))),
  );
  picker.acceptDropsOn(element);

  function paint() {
    const current = state;
    const need = current && NEEDS.find(([holds]) => holds(current));
    needs.replaceChildren(
      ...(failure ? [notice({ glyph: "alert", tone: "bad", title: "This page could not be read", body: failure, action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: () => load() })) })] : []),
      ...(need ? [h("div", { class: "projects-guard-need" }, icon("alert", 18), h("div", {}, h("strong", { text: need[1] }), h("span", { text: need[2] || current?.clouds_detail })), need[3] && h("a", { class: "btn small", href: "#/apps" }, "Open Apps"))] : []),
    );
    status.paint({ target, copy });
    plan?.update({ target, copy });
    planHolder.classList.toggle("off", Boolean(need) || !target || Boolean(target.blocked));
    planHolder.inert = planHolder.classList.contains("off");
    const choices = plan?.read();
    const action = target && choices ? actionOf({ target, choices }) : { label: "Sync now", risky: false };
    const unmet = [
      need && `${need[1]}.`,
      !target && "Pick a repository first.",
      target?.blocked && "This folder cannot be given a copy from here.",
      target && !target.blocked && (choices?.cloud || target.cloud) === "" && "Choose a cloud.",
      target?.state === "Missing" && copy?.phase === "done" && !copy.look.problem && !copy.look.found && "There is nothing to bring back: the cloud holds no copy of it.",
      plan?.lock.problem(),
    ].filter(Boolean);
    go.lastElementChild!.textContent = action.label;
    go.className = `btn ${action.risky ? "danger" : "primary"}`;
    go.disabled = busy || !plan || unmet.length > 0;
    problem.textContent = busy || !target ? "" : (unmet[0] || "");
  }

  // Asks the cloud whether the copy is there. It is asked once for each pick and again after a run, not while the plan is being changed.
  async function look() {
    if (!target || target.blocked || !state || state.clouds_problem) return;
    const cloud = plan?.read().cloud || target.cloud;
    if (cloud === "") return;
    const asked = `${target.path}\n${cloud}`;
    copy = { phase: "looking", asked };
    paint();
    const result = await lookForCopy(cloud, target.remote_path).then((found) => ({ phase: "done" as const, asked, look: found }), (error: Error) => ({ phase: "failed" as const, asked, message: error.message }));
    if (copy?.asked !== asked) return;
    copy = result;
    paint();
  }

  async function pick(path: string) {
    picked = path;
    const mine = (ticket += 1);
    picker.mark(path);
    const found = await readTarget(path, plan?.read().cloud ?? "").catch((error: Error) => ({ path, name: path, state: "Missing" as const, cloud_from: "none" as const, remote_from: "none" as const, include_ignored: false, changes: "", branch: null, committed_at: null, registered: false, guarded: false, cloud: "", remote_path: "", blocked: error.message }));
    if (mine !== ticket) return;
    const moved = found.path !== target?.path;
    target = found;
    picker.mark(found.path);
    if (moved) copy = null;
    paint();
    if (moved || !copy) look();
  }

  async function load() {
    element.classList.add("loading");
    try {
      state = await readGuardState();
      failure = "";
    } catch (cause) {
      const error = asError(cause);
      // A server started before this page existed has none of its addresses.
      failure = error instanceof HttpError && error.status === 404 ? "The web UI that is running is older than this page" : error.message;
      keeper.spoil();
    }
    element.classList.remove("loading");
    if (state) {
      picker.update(state);
      // The plan is built on the clouds and the key this machine has, so it is built anew when a reading finds those changed.
      const built = JSON.stringify([state.own_key, state.clouds, state.default_cloud]);
      if (built !== planFor) {
        planFor = built;
        plan = createPlan({ state, onChange: () => changed() });
        planHolder.replaceChildren(plan.element);
      }
    }
    paint();
    // With nothing picked the page opens on the first repository that has an encrypted copy, so there is something to read on arrival.
    if (state && !picked) picked = state.repositories.find((repository) => repository.guarded)?.path ?? "";
    if (state && picked) await pick(picked);
  }

  // The plan changed. A change of cloud moves where the copy would be, so the cloud is asked again; nothing else needs it.
  function changed() {
    const cloud = plan?.read().cloud || target?.cloud || "";
    paint();
    if (target && copy && copy.asked !== `${target.path}\n${cloud}`) look();
  }

  async function run() {
    if (busy || !target || !plan) return;
    busy = true;
    paint();
    await runGuard({ context, target, choices: plan.read(), lock: plan.lock, holder: outcome, onDone: () => (copy = null) });
    busy = false;
    await load();
    outcome.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  const keeper = staleKeeper(element, () => !busy && load());
  return {
    element,
    show: () => keeper.ensure(),
    adopt(preset: Preset) {
      if (typeof preset.repo === "string" && preset.repo !== "" && preset.repo !== ".") pick(preset.repo);
    },
  };
}
