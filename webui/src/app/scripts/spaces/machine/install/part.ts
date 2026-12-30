import { type CurrentState, UPDATE_HASH, readState } from "../update/words";
import type { ActionTask } from "../update/run";
import { type Lane, type Release, type InstallationView, INSTALL_PATH, PART_HASHES, installBlocker, laneOf, readFolder, readPlan, readRelease, switchArguments, usualTrouble } from "./words";
import type * as Wire from "../../../../../api/contracts";
import type { AppContext, Preset } from "../../../context";
import "../../../../styles/machine_install.css";
import { toast } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { confirmSwitch } from "./confirm";
import { createLanes } from "./lanes";
import { openSourceSheet } from "./source_sheet";

// This part's stylesheet comes with it, the first time the page is opened: the app's start does not grow with it. The page waits for it, so
// the card is never drawn bare.

const isOn = (value: string | undefined) => value === "true" || value === "on";

// How StackOps itself is installed, as a part of Update StackOps: the card that says where it comes from and switches between the released
// package and a source folder (`devops self install`), and the sheet that gets the source (`devops self clone`). The page runs what they
// start through `follow`, so their runs are watched and reported the way an update is. `isBusy` says a run of the page is still going.
export function createInstallPart({ activity, tools, getEffects, isBusy, follow, onState }: Pick<AppContext, "activity" | "tools"> & { getEffects(): Wire.UpdateEffects | null; isBusy(): boolean; follow(action: ActionTask): Promise<void>; onState(fresh: CurrentState): void }) {
  let plan: Wire.MachineInstallPlan | null = null;
  let failure = "";
  let release: Release | null = null;
  // What sits at the folder the tool runs from when that is not the usual one, which the plan already covers. It is read again after each
  // reading of the plan (`current` is false until then), and what was read before stays on show meanwhile.
  let origin: { path: string; folder: Wire.FolderView | null; current: boolean } = { path: "", folder: null, current: false };
  let wanted: { target: Lane | "" } | null = null;
  let asking = false;
  let painted: InstallationView | null = null;
  const lanes = createLanes({ tools, onSwitch: switchTo, onSource: () => openSource({}), onRetry: () => load(false) });

  const repaint = () => painted && paint(painted);

  function paint({ state, busy }: InstallationView) {
    painted = { state, busy };
    const used = state.installed && laneOf(state) === "source" ? state.installed.origin : "";
    if (plan !== null && used !== "" && used !== plan.usual.path && (used !== origin.path || !origin.current)) {
      origin = { path: used, folder: used === origin.path ? origin.folder : null, current: true };
      readFolder(used).then((found) => origin.path === used && ((origin.folder = found), repaint()), () => {});
    }
    lanes.paint({ state, plan, failure, release, folder: plan !== null && used === plan.usual.path ? plan.usual : used === origin.path ? origin.folder : null, busy });
    if (wanted !== null && (plan !== null || failure !== "")) {
      const { target } = wanted;
      wanted = null;
      requestAnimationFrame(() => lanes.flash(target));
    }
  }

  // In steps, as the page reads: this machine first, then PyPI, each drawn as it arrives. A release lookup that cannot be asked is shown the
  // way a network that is down is.
  function load(fresh: boolean) {
    readPlan().then((found) => (([plan, failure, origin.current] = [found, "", false]), repaint()), (error) => (([plan, failure] = [null, error.message]), repaint()));
    readRelease(fresh).then((found) => ((release = found), repaint()), () => ((release = { trouble: "server", enough: true }), repaint()));
  }

  async function switchTo(target: Lane) {
    if (asking || isBusy()) return;
    asking = true;
    try {
      // What the person agrees to is read at this moment, not when the card was drawn.
      const [state, found] = await Promise.all([readState(), readPlan()]);
      plan = found;
      onState(state);
      if (installBlocker(state, plan, "") !== null || (target === "source" && usualTrouble(plan.usual) !== "")) return;
      const runArguments = switchArguments(target);
      const ask = agentButton(activity, { title: "Confirm the switch", commands: [INSTALL_PATH], notes: [`The command about to run is \`stackops ${runArguments.join(" ")}\`.`], ideas: ["What will this switch change on my machine?"] }, { small: true });
      if (!(await confirmSwitch({ target, state, plan, effects: getEffects(), ask }))) return;
      const expect: Pick<Wire.InstallView, "source" | "origin"> = target === "package" ? { source: "index", origin: "" } : { source: "checkout", origin: plan.usual.path };
      await follow({ kind: "switch", target, expect, title: target === "package" ? "Install the released package" : "Install from the source folder", emoji: "🔁", arguments: runArguments });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    } finally {
      asking = false;
    }
  }

  function openSource(preset: Preset) {
    const sheet = openSourceSheet({
      preset, activity, tools, isBusy,
      onStart: ({ title, folder, install, arguments: runArguments }) =>
        follow({
          kind: "source", title, emoji: "📥", arguments: runArguments, folder, install, expect: { source: "checkout", origin: folder.path },
          settle: async () => ({ folderAfter: await readFolder(folder.path).catch(() => null) }),
        }).catch((error: unknown) => toast(error instanceof Error ? error.message : String(error))),
    });
    // The sheet's address is only a way in. Once it is closed the page is at its own address again, so the same way in works a second time.
    sheet.closed.then(() => location.hash === PART_HASHES.source && history.replaceState(null, "", UPDATE_HASH));
  }

  return {
    element: lanes.element, paint, load, openSource,
    // Someone opened one of the two tools: the sheet for the source, and the card, lit once, for the install.
    arrive(part: keyof typeof PART_HASHES, preset: Preset) {
      if (part === "source") return openSource(preset);
      wanted = { target: isOn(preset.dev) ? "source" : "" };
      repaint();
    },
  };
}
