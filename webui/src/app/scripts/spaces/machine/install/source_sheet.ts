import { type CurrentState, readState } from "../update/words";
import { type InstallStep, readDryRun, stepList } from "./dry_run";
import type * as Wire from "../../../../../api/contracts";
import type { AppContext, Preset } from "../../../context";
import { type DomChild, debounce, h, toast } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { openSheet } from "../../../overlays";
import { button, emojiTile, notice, skeleton } from "../../../widgets";
import { confirmInstallFrom } from "./confirm";
import { choiceFrom, choiceTrouble, createSourceForm } from "./source_form";
import { createSwitches } from "./source_switches";
import { CLONE_PATH, cloneArguments, readFolder, readPlan, readRefs } from "./words";
import { orRestart } from "../../../server_restart";

const DRY_RUN_PAUSE_MILLISECONDS = 200;
const NO_REFS: Omit<Wire.RefsView, "checked_at"> = { trouble: "no_answer", default_branch: "", branches: [], tags: [], more_tags: 0 };
let shown: ReturnType<typeof openSheet> | null = null;

const section = (title: string, ...content: (DomChild | DomChild[])[]) => h("section", { class: "machine-install-section" }, h("h3", { text: title }), ...content);

// "Get the StackOps source", the sheet `devops self clone` opens as: a folder, where the source comes from, a branch or tag, and what to do
// with it, with the command's own dry run under the choices so the git and uv steps are read before anything runs. A sheet and not a part
// of the page: it is a form used now and then, and what its run did is shown on the page behind it, which stays after the sheet is gone.
// `onStart` gets the command to run. `isBusy` says a task of the page is still running. A second call while it is open returns the one on show.
export function openSourceSheet({ preset, activity, tools, isBusy, onStart }: Pick<AppContext, "activity" | "tools"> & { preset: Preset; isBusy(): boolean; onStart(action: { title: string; folder: Wire.FolderView; install: boolean; arguments: string[] }): void }) {
  if (shown) return shown;
  const sheet = openSheet({ label: "Get the StackOps source", wide: true });
  shown = sheet;
  sheet.closed.then(() => (shown = null));
  sheet.panel.classList.add("machine-install-sheet");
  const content = h("div", { class: "machine-install-content" }, skeleton(4, "row"));
  sheet.body.append(
    h(
      "header",
      { class: "tool-head" },
      emojiTile("📥", CLONE_PATH, 56),
      h("div", {}, h("span", { class: "overline", text: "Machine › Update StackOps" }), h("h1", { text: "Get the StackOps source" }), h("p", { text: "Download the repository into a folder, or work on one that is already there. StackOps can be installed from it in the same go." })),
    ),
    content,
  );

  async function load() {
    content.replaceChildren(...skeleton(4, "row"));
    try {
      const [state, plan] = await Promise.all([readState(), readPlan()]);
      build(state, plan);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      content.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "This machine could not be read", body: error.message, action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: load })) }));
    }
  }

  function build(state: CurrentState, plan: Wire.MachineInstallPlan) {
    const choice = choiceFrom(preset, plan);
    let steps: InstallStep[] | null = null;
    let problem = "";
    let starting = false;
    let asking: AbortController | null = null;
    const dry = h("div", { class: "machine-install-dry" });
    const go = button({ label: "Download the source", glyph: "download", tone: "primary", onclick: start });
    const note = h("span", { class: "machine-install-foot-note" });
    const form = createSourceForm({ choice, plan, onChange: changed });
    const switches = createSwitches({ choice, onChange: changed });

    function paintFoot() {
      const reuses = choice.folder?.kind === "checkout";
      const moves = choice.pull || choice.branch !== "";
      go.querySelector("span")!.textContent = !reuses ? (choice.install ? "Download and install" : "Download the source") : !choice.install ? "Update the folder" : moves ? "Update and install" : "Install from this folder";
      go.disabled = starting || isBusy() || steps === null || steps.length === 0;
      note.textContent = isBusy() ? "A task from this page is still running." : "";
    }

    function paintDry() {
      const trouble = choiceTrouble(choice, plan);
      if (trouble) dry.replaceChildren(h("p", { class: "machine-install-dry-note", text: trouble }));
      else if (problem) dry.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "The command would stop at once", body: problem }));
      else if (steps === null) dry.replaceChildren(...skeleton(2, "row"));
      else if (steps.length === 0) dry.replaceChildren(h("p", { class: "machine-install-dry-note", text: "Nothing would change, and the folder stays as it is. Pick a branch or tag, bring it up to date, or install StackOps from it." }));
      else dry.replaceChildren(stepList(steps), h("p", { class: "machine-install-dry-note", text: "This is what the command itself says it would run. Nothing has been changed yet." }));
    }

    // The command's own dry run for the choices as they stand. An answer for choices that have changed since is dropped.
    const ask = debounce(async () => {
      if (choice.folder === null || choiceTrouble(choice, plan)) return;
      const mine = (asking = new AbortController());
      try {
        const found = await readDryRun(cloneArguments(choice, true), mine.signal);
        if (mine !== asking) return;
        [steps, problem] = [found, ""];
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        if (mine !== asking || error.name === "AbortError") return;
        [steps, problem] = [null, error.message];
      }
      paintDry();
      paintFoot();
    }, DRY_RUN_PAUSE_MILLISECONDS);

    function changed() {
      asking?.abort();
      asking = null;
      [steps, problem] = [null, ""];
      form.paint();
      switches.paint({ state, plan });
      paintDry();
      paintFoot();
      ask();
    }

    async function start() {
      if (go.disabled || !choice.folder || !steps) return;
      starting = true;
      paintFoot();
      try {
        // What the person agrees to is read at this moment: the folder can have changed while the sheet was open.
        const now = await readFolder(choice.folder.path);
        if (now.kind !== choice.folder.kind) {
          toast("The folder changed while this was open. Check the steps again.", "info");
          await form.look();
          return;
        }
        const runArguments = cloneArguments(choice, false);
        if (choice.install) {
          state = await readState();
          const agent = agentButton(activity, { title: "Confirm the install", commands: [CLONE_PATH], notes: [`The command about to run is \`stackops ${runArguments.join(" ")}\`.`], ideas: ["What will this change on my machine?"] }, { small: true });
          if (!(await confirmInstallFrom({ folder: choice.folder, steps, state, plan, ask: agent }))) return;
        }
        sheet.close();
        onStart({ arguments: runArguments, title: go.textContent, folder: choice.folder, install: choice.install });
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        toast(error.message);
      } finally {
        starting = false;
        paintFoot();
      }
    }

    content.replaceChildren(form.element, section("What to do with it", switches.element), section("What it will do", dry));
    sheet.foot.hidden = false;
    sheet.foot.replaceChildren(
      button({ label: "All options", glyph: "sliders", tone: "ghost", title: "The clone command's own form, with every option it has", onclick: () => tools.open(CLONE_PATH, { plain: true }) }),
      h("span", { class: "spacer" }),
      note,
      go,
    );
    readRefs().then(form.setRefs, () => form.setRefs(NO_REFS));
    form.look();
  }

  load();
  return sheet;
}
