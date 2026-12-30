import { type CurrentState, home } from "../update/words";
import { type SourceChoice, cloneArguments, installBlocker } from "./words";
import type * as Wire from "../../../../../api/contracts";
import { type DomChild, h, icon, shellQuote } from "../../../../../scripts/dom";
import { copyChip } from "../../../widgets";
import { plural } from "../../../words";
import { folderTrouble } from "./folder_card";

// One switch with what it does in a sentence, and under it what that means for the folder picked. The switch is made once and only its state
// and words change afterwards, so it keeps the keyboard focus while the sheet repaints.
function optionRow(title: string, onToggle: () => void) {
  const hint = h("p", { class: "field-hint" });
  const toggle = h("button", { class: "field toggle-row", type: "button", role: "switch", onclick: onToggle }, h("div", {}, h("div", { class: "field-label" }, h("span", { text: title })), hint), h("i", { class: "switch" }));
  const facts = h("div", { class: "machine-install-option-facts" });
  return { element: h("div", { class: "machine-install-option" }, toggle, facts), toggle, hint, facts };
}

const remark = (tone: string, ...content: (DomChild | DomChild[])[]) => h("p", { class: `machine-install-remark ${tone}` }, icon(tone === "warn" ? "alert" : "info", 15), h("span", {}, ...content));

// Why a checkout cannot be brought up to date as it stands, or "". Naming a branch to move to settles the first two.
function pullTrouble(checkout: Wire.CheckoutView, branch: string) {
  if (checkout.unfinished) return `A ${checkout.unfinished} is waiting to be finished in that folder, and git pulls nothing until it is.`;
  if (branch) return "";
  if (checkout.branch === "") return "No branch is checked out, so there is nothing to bring up to date. Pick a branch above.";
  if (checkout.upstream === "") return `The branch ${checkout.branch} follows nothing, so there is nowhere to pull from.`;
  return "";
}

// The sheet's three switches: a shallow copy for a new download, bringing a folder that is already there up to date, and installing from the
// folder afterwards. Each shows only where it applies, and one that cannot work here is switched off with the reason under it.
export function createSwitches({ choice, onChange }: { choice: SourceChoice; onChange(): void }) {
  const flip = (key: "shallow" | "pull" | "install") => () => {
    choice[key] = !choice[key];
    onChange();
  };
  const shallow = optionRow("Shallow copy", flip("shallow"));
  const pull = optionRow("Bring it up to date", flip("pull"));
  const install = optionRow("Install StackOps from it afterwards", flip("install"));
  const element = h("div", { class: "machine-install-options" }, shallow.element, pull.element, install.element);

  function paint({ state, plan }: { state: CurrentState; plan: Wire.MachineInstallPlan }) {
    // A folder that cannot take the source is no folder to these: its card already says what is wrong with it.
    const folder = choice.folder !== null && folderTrouble(choice.folder) === "" ? choice.folder : null;
    const reuses = folder?.kind === "checkout";
    const checkout = reuses && folder.checkout?.problem === "" ? folder.checkout : null;
    shallow.element.hidden = reuses;
    shallow.hint.textContent = `Downloads ${choice.depth === 1 ? "the newest commit" : `the newest ${choice.depth} commits`} without the history behind ${choice.depth === 1 ? "it" : "them"}. Smaller and quicker, and git can fetch the rest later.`;
    pull.element.hidden = !reuses;
    if (checkout) {
      const stopped = pullTrouble(checkout, choice.branch);
      if (stopped) choice.pull = false;
      pull.toggle.disabled = stopped !== "";
      pull.hint.textContent = `Pulls what ${choice.branch ? `the branch ${choice.branch} follows` : checkout.upstream || "the branch it follows"} has and this folder does not. It only moves forward.`;
      pull.facts.replaceChildren(...(stopped ? [remark("", stopped)] : checkout.behind > 0 ? [remark("", `${plural(checkout.behind, "commit")} ${checkout.behind === 1 ? "was" : "were"} waiting at its last fetch.`)] : []));
    }
    // Where the install cannot be started from here, the command to run in a terminal is the one these choices add up to.
    const blocker = installBlocker(state, plan, folder ? cloneArguments({ ...choice, folder, install: true }, false).map(shellQuote).join(" ") : "devops self clone --install");
    if (blocker) choice.install = false;
    install.toggle.disabled = blocker !== null || folder === null;
    install.hint.textContent = "uv replaces its stackops tool with one that runs straight from this folder. An edit there then takes effect the next time a command starts.";
    const already = state.installed?.uv_tool && state.installed.source === "checkout" && state.installed.origin === folder?.path;
    install.facts.replaceChildren(
      ...(blocker ? [remark("warn", h("strong", { text: `${blocker.title}. ` }), blocker.body), copyChip(blocker.command)] : []),
      ...(!blocker && already ? [remark("", "StackOps already runs from this folder. Installing again rebuilds the tool and its Python environment.")] : []),
      ...(!blocker && choice.install && folder && !folder.usual
        ? [remark("warn", `Update StackOps does not follow this folder. It looks for a source folder at ${home(plan.usual.path)}, and ${plan.usual.project ? "installs from that one" : "with none there it installs the released package"} in its place.`)]
        : []),
    );
    for (const [key, row] of [["shallow", shallow], ["pull", pull], ["install", install]] as const) row.toggle.setAttribute("aria-checked", String(choice[key]));
  }

  return { element, paint };
}
