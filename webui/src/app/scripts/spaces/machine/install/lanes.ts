import { type CurrentState, home } from "../update/words";
import { type Lane, type Release, type InstallationView, INSTALL_PATH, checkoutLine, installBlocker, laneOf, usualTrouble } from "./words";
import type * as Wire from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import { type DomChild, h, icon } from "../../../../../scripts/dom";
import { button, copyChip, glyphTile, notice, pathChip, pill } from "../../../widgets";
import { relativeTime } from "../../../words";
import { orRestart } from "../../../server_restart";

const line = (...content: (DomChild | DomChild[])[]) => h("p", { class: "machine-install-line" }, ...content);
const trouble = (text: string) => h("p", { class: "machine-install-remark warn" }, icon("alert", 15), h("span", { text }));
const waiting = (text: string) => h("p", { class: "machine-install-line dim" }, h("i", { class: "ring" }), h("span", { text }));

// What a copy that is neither the released package nor a source folder is, said above the two choices.
function otherCopy(state: CurrentState) {
  const install = state.installed;
  if (!install) return "StackOps runs here from its source files, with no install on record. Either choice installs it as one of uv's tools, beside those files.";
  if (!install.uv_tool) return `The copy that runs now is not one of uv's tools. Either choice installs StackOps as a uv tool beside it, and this copy stays at ${install.version}.`;
  return `uv's stackops tool was installed from ${home(install.origin)}, which is neither of these. Either choice replaces it.`;
}

function packageFacts(state: CurrentState, release: Release | null, used: boolean) {
  if (used && state.installed) return [line(`Version ${state.installed.version}, installed ${relativeTime(state.installed.installed_at)}.`)];
  if (release === null) return [waiting("Asking PyPI which release you would get")];
  if (release.trouble) return [line("PyPI did not say which release you would get. The switch asks again by itself.")];
  if (!release.enough) return [trouble(`This copy asks for ${release.minimum} or newer, and the newest release is ${release.version}. Until that release is out, the switch finds nothing to install.`)];
  return [line(`You would get ${release.version}, which came out ${relativeTime(release.released_at) || "some time ago"}.`)];
}

// How the folder the tool runs from, or would run from, stands. `folder` is what the server read at that path, or null while it is on its way.
function sourceFacts(state: CurrentState, plan: Wire.MachineInstallPlan, folder: Wire.FolderView | null, used: boolean) {
  const { usual } = plan;
  const shown = used ? folder : usual;
  const checkout = shown?.checkout && shown.checkout.problem === "" ? shown.checkout : null;
  const head = checkout?.head;
  const facts = [];
  if (used && state.installed) facts.push(pathChip(state.installed.origin));
  else if (usual.kind === "missing") facts.push(line("There is no source folder yet. The source is downloaded first, into"), pathChip(usual.path));
  else if (usual.project) facts.push(line("A folder is ready at"), pathChip(usual.path));
  if (checkout) facts.push(line(`${checkoutLine(checkout)}.`), head && h("p", { class: "machine-install-line dim" }, `Last commit "${head.title}", ${relativeTime(head.committed_at)}.`));
  if (used && !shown?.usual && shown) facts.push(trouble(`Update StackOps does not follow this folder. It looks for a source folder at ${home(usual.path)}.`));
  if (!used && usualTrouble(usual)) facts.push(trouble(usualTrouble(usual)));
  if (!plan.git_ready) facts.push(trouble("Git is not installed, and the source is downloaded with it. Install git, then check again."));
  return facts;
}

// "Where StackOps comes from": the released package and a source folder side by side, the one in use marked, and a switch to the other.
// `onSwitch(target)` asks first and then runs `devops self install`; `onSource()` opens the sheet that gets the source. `onRetry` reads
// this machine again after a reading that failed, which is also what a web UI started before this part existed answers with.
export function createLanes({ tools, onSwitch, onSource, onRetry }: { tools: AppContext["tools"]; onSwitch(target: Lane): void; onSource(): void; onRetry(): void }) {
  const body = h("div", { class: "machine-install-lanes-body" }, h("div", { class: "skeleton card" }));
  const element = h(
    "section",
    { class: "machine-update-card machine-install-lanes" },
    h(
      "header",
      { class: "machine-update-card-head" },
      h("h2", { text: "Where StackOps comes from" }),
      h("span", { class: "spacer" }),
      button({ label: "All options", glyph: "sliders", small: true, tone: "ghost", title: "The install command's own form", onclick: () => tools.open(INSTALL_PATH, { plain: true }) }),
    ),
    body,
  );
  let shown = "";

  function lane({ id, glyph, hue, title, lede, used, facts, actions }: { id: Lane; glyph: string; hue: number; title: string; lede: string; used: boolean; facts: DomChild[]; actions: HTMLElement[] }) {
    return h(
      "article",
      { class: `machine-install-lane${used ? " in-use" : ""}`, "data-lane": id },
      h("header", {}, glyphTile(glyph, hue, 42), h("div", {}, h("h3", { text: title }), h("p", { text: lede })), used && pill("In use", "good")),
      h("div", { class: "machine-install-lane-facts" }, facts),
      h("div", { class: "machine-install-lane-actions" }, actions),
    );
  }

  // Drawn again only when what it says changed, so a lookup that arrives does not take the keyboard focus off a button.
  function paint({ state, plan, failure, release, folder, busy }: InstallationView & { plan: Wire.MachineInstallPlan | null; failure: string; release: Release | null; folder: Wire.FolderView | null }) {
    const now = JSON.stringify([state.installed, state.checkout, plan, failure, release, folder, busy]);
    if (now === shown) return;
    shown = now;
    if (failure) {
      body.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "How StackOps can be installed here could not be read", body: failure, action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: onRetry })) }));
      return;
    }
    if (plan === null) {
      body.replaceChildren(h("div", { class: "skeleton card" }));
      return;
    }
    const used = laneOf(state);
    const blocker = installBlocker(state, plan, `devops self install${used === "package" ? " --dev" : ""}`);
    const stopped = busy || blocker !== null;
    // With no uv tool of either kind to switch from, the same two commands are a first install.
    const toPackage = button({ label: used === "" ? "Install the released package" : "Switch to the released package", glyph: "sync", onclick: () => onSwitch("package") });
    toPackage.disabled = stopped || release?.enough === false;
    const toSource = button({ label: used === "" ? "Install from the source folder" : "Switch to the source folder", glyph: "sync", onclick: () => onSwitch("source") });
    toSource.disabled = stopped || usualTrouble(plan.usual) !== "" || (plan.usual.kind === "missing" && !plan.git_ready);
    const getSource = button({ label: "Get the source", glyph: "download", title: "Pick the folder, the branch, and HTTPS or SSH", onclick: () => onSource() });
    body.replaceChildren(
      ...(used === "" ? [h("p", { class: "machine-install-remark" }, icon("info", 15), h("span", { text: otherCopy(state) }))] : []),
      h(
        "div",
        { class: "machine-install-pair" },
        lane({
          id: "package", glyph: "cube", hue: 200, title: "The released package", used: used === "package",
          lede: "Downloaded from PyPI, the Python package index. It changes only when you update.",
          facts: packageFacts(state, release, used === "package"), actions: used === "package" ? [] : [toPackage],
        }),
        h("span", { class: "machine-install-between", title: "You can switch either way" }, icon("sync", 18)),
        lane({
          id: "source", glyph: "branch", hue: 268, title: "A source folder", used: used === "source",
          lede: "A copy of the repository on this machine, kept with git. StackOps runs straight from it, so an edit there takes effect the next time a command starts.",
          facts: sourceFacts(state, plan, folder, used === "source"), actions: used === "source" ? [getSource] : [toSource, getSource],
        }),
      ),
      ...(blocker ? [h("div", { class: "machine-update-reason" }, icon("alert", 18), h("div", {}, h("strong", { text: blocker.title }), h("p", { text: blocker.body }), copyChip(blocker.command)))] : []),
    );
  }

  // Brings the card into view and lights it once, for someone who arrived by opening one of the tools.
  function flash(target: Lane | "") {
    element.scrollIntoView({ behavior: "smooth", block: "center" });
    const lit = (target && element.querySelector<HTMLElement>(`[data-lane="${target}"]`)) || element;
    lit.classList.remove("machine-install-flash");
    void lit.offsetWidth;
    lit.classList.add("machine-install-flash");
  }

  return { element, paint, flash };
}
