import { h, toast } from "/assets/scripts/dom.js";
import { agentButton } from "../../../agent_ask.js";
import { UPDATE_HASH, readState } from "../update/words.js";
import { confirmSwitch } from "./confirm.js";
import { createLanes } from "./lanes.js";
import { openSourceSheet } from "./source_sheet.js";
import { INSTALL_PATH, PART_HASHES, installBlocker, laneOf, readFolder, readPlan, readRelease, switchArguments, usualTrouble } from "./words.js";

// This part's stylesheet comes with it, the first time the page is opened: the app's start does not grow with it. The page waits for it, so
// the card is never drawn bare.
const STYLES = "/assets/app/styles/machine_install.css";
if (!document.querySelector(`link[href="${STYLES}"]`)) await new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));

const isOn = (value) => value === true || value === "true" || value === "on";

// How StackOps itself is installed, as a part of Update StackOps: the card that says where it comes from and switches between the released
// package and a source folder (`devops self install`), and the sheet that gets the source (`devops self clone`). The page runs what they
// start through `follow`, so their runs are watched and reported the way an update is. `isBusy` says a run of the page is still going.
export function createInstallPart({ activity, tools, getEffects, isBusy, follow, onState }) {
  let plan = null;
  let failure = "";
  let release = null;
  // What sits at the folder the tool runs from when that is not the usual one, which the plan already covers. It is read again after each
  // reading of the plan (`current` is false until then), and what was read before stays on show meanwhile.
  let origin = { path: "", folder: null, current: false };
  let wanted = null;
  let asking = false;
  let painted = null;
  const lanes = createLanes({ tools, onSwitch: switchTo, onSource: () => openSource({}), onRetry: () => load(false) });

  const repaint = () => painted && paint(painted);

  function paint({ state, busy }) {
    painted = { state, busy };
    const used = laneOf(state) === "source" ? state.installed.origin : "";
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
  function load(fresh) {
    readPlan().then((found) => (([plan, failure, origin.current] = [found, "", false]), repaint()), (error) => (([plan, failure] = [null, error.message]), repaint()));
    readRelease(fresh).then((found) => ((release = found), repaint()), () => ((release = { trouble: "server", enough: true }), repaint()));
  }

  async function switchTo(target) {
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
      const expect = target === "package" ? { source: "index", origin: "" } : { source: "checkout", origin: plan.usual.path };
      await follow({ kind: "switch", target, expect, title: target === "package" ? "Install the released package" : "Install from the source folder", emoji: "🔁", arguments: runArguments });
    } catch (error) {
      toast(error.message);
    } finally {
      asking = false;
    }
  }

  function openSource(preset) {
    const sheet = openSourceSheet({
      preset, activity, tools, isBusy,
      onStart: ({ title, folder, install, arguments: runArguments }) =>
        follow({
          kind: "source", title, emoji: "📥", arguments: runArguments, folder, install, expect: { source: "checkout", origin: folder.path },
          settle: async () => ({ folderAfter: await readFolder(folder.path).catch(() => null) }),
        }).catch((error) => toast(error.message)),
    });
    // The sheet's address is only a way in. Once it is closed the page is at its own address again, so the same way in works a second time.
    sheet.closed.then(() => location.hash === PART_HASHES.source && history.replaceState(null, "", UPDATE_HASH));
  }

  return {
    element: lanes.element, paint, load, openSource,
    // Someone opened one of the two tools: the sheet for the source, and the card, lit once, for the install.
    arrive(part, preset) {
      if (part === "source") return openSource(preset);
      wanted = { target: isOn(preset.dev) ? "source" : "" };
      repaint();
    },
  };
}
