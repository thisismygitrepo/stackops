import { type MountPlan, type MountRun, type MountNote, findDevice, titleOf } from "./mount/model";
import type * as Wire from "../../../../api/contracts";
import { HttpError } from "../../../../scripts/state";
import type { AppContext, Preset } from "../../context";
import "../../../styles/machine_mount.css";
import { formatClock, h } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { staleKeeper } from "../../data";
import { aimBackLink, backLink } from "../../space_kit";
import { button, notice } from "../../widgets";
import { readPicture } from "./mount/api";
import { mountBanner } from "./mount/banner";
import { createDeviceList } from "./mount/device_list";
import { createPlanCard } from "./mount/plan_card";
import { runMount } from "./mount/run";
import { MOUNT_HASH, MOUNT_PATH, blockText } from "./mount/words";

const MACHINE_HASH = "#/machine";
// Up to this width the card sits under the list (machine_mount.css), so choosing a device has to bring it into view.
const STACKED_LAYOUT = "(max-width: 1100px)";

// What the view was opened with and from where, kept until the page takes them: `open` can run before the page is made.
let asked: Preset | null = null;
let origin = MACHINE_HASH;
let arrive = () => {};

// `preset` holds values by the command's parameter names. Its `device_query` names the device to start with, the way the command reads one.
export function open(_context: AppContext, { preset }: { preset: Preset }) {
  asked = preset;
  if (location.hash === MOUNT_HASH) return arrive();
  origin = location.hash || "#/";
  location.hash = MOUNT_HASH;
}

// Mount a device, at #/machine/mount: the devices are on screen on arrival, one is chosen, the card beside the list says where it goes and what
// will be asked for, and the mount runs as a task in the Activity panel. Afterwards the page says whether it worked and where the device is.
export function createPart({ activity, tools }: AppContext) {
  let picture: Wire.MountPicture | null = null;
  let problem: Error | null = null;
  let picked = "";
  // Values the view was opened with, for the plan of the device that gets chosen, and why the device it was opened for is not chosen.
  let preset: Preset | null = null;
  let note: MountNote | null = null;
  let run: MountRun | null = null;
  let launching = false;
  let ticket = 0;
  let readAt = 0;
  // A visit that has not seen the devices yet. The one device that can be mounted is chosen for it, so the usual case is a single click.
  let fresh = true;

  const reload = () => keeper.load();
  const list = createDeviceList({
    onRefresh: reload,
    onPick(device) {
      picked = device.path;
      note = null;
      paint();
      if (matchMedia(STACKED_LAYOUT).matches) plan.element.scrollIntoView({ block: "nearest", behavior: "smooth" });
    },
  });
  const plan = createPlanCard({ tools, onMount: mount });
  const back = backLink(MACHINE_HASH, "Machine");
  const stamp = h("span", { class: "mount-stamp" });
  const refresh = button({ label: "Refresh", glyph: "refresh", onclick: reload });
  const bannerHolder = h("div");
  const problemHolder = h("div");
  const columns = h("div", { class: "mount-columns" }, list.element, plan.element);
  const element = h(
    "div",
    { class: "mount", hidden: true },
    h(
      "header",
      { class: "view-head" },
      h("div", { class: "view-title" }, back, h("h1", { text: "Mount a device" }), h("p", { text: "Pick a disk or one of its parts, say where it should appear, and mount it." })),
      h("div", { class: "view-actions" }, stamp, agentButton(activity, { commands: [MOUNT_PATH] }), button({ label: "Every option", glyph: "sliders", title: "The command's own form, with everything it can do", onclick: () => tools.open(MOUNT_PATH, { plain: true }) }), refresh),
    ),
    bannerHolder,
    problemHolder,
    columns,
  );

  // The device the view was opened for is chosen when it can be mounted. Otherwise the card says why it is not.
  function takeAsked(picture: Wire.MountPicture) {
    const given = asked;
    asked = null;
    if (!given) return;
    note = null;
    if (Object.keys(given).length === 0) return;
    preset = given;
    list.showAll();
    const query = typeof given.device_query === "string" ? given.device_query.trim() : "";
    if (query === "") return;
    const wanted = findDevice(picture.devices, query);
    picked = wanted?.state === "ready" ? wanted.path : "";
    if (!wanted) note = { title: `"${query}" is not in the list`, body: "No device attached to this machine goes by that name, or more than one does. Choose one from the list." };
    else if (wanted.state === "mounted") note = { title: `${titleOf(wanted)} is already mounted`, body: `It is at ${wanted.mounted_at}.` };
    else if (wanted.state === "blocked") note = { title: `${titleOf(wanted)} cannot be mounted here`, body: blockText(wanted, picture.system) };
  }

  function settle() {
    if (!picture) return;
    takeAsked(picture);
    if (picture.devices.find((device) => device.path === picked)?.state !== "ready") picked = "";
    const waiting = picture.devices.filter((device) => device.state === "ready");
    if (fresh && picked === "" && !note && waiting.length === 1) picked = waiting[0].path;
    fresh = false;
  }

  function paint() {
    stamp.textContent = picture && readAt ? `Read at ${formatClock(readAt)}` : "";
    bannerHolder.replaceChildren(
      ...(run
        ? [
            mountBanner(run, {
              onReveal: () => run && activity.reveal(run.id),
              // Letting go of a mount that is still running does not stop it. The page stops waiting, and the list is read again when it ends.
              onDismiss() {
                run = null;
                paint();
              },
            }),
          ]
        : []),
    );
    const unsupported = problem instanceof HttpError && problem.status === 501;
    problemHolder.replaceChildren(
      ...(problem
        ? [
            notice({
              glyph: unsupported ? "plug" : "alert", tone: unsupported ? "" : "bad", title: unsupported ? "Mounting is not available on this system" : "The device list could not be read", body: problem.message,
              action: !unsupported && button({ label: "Try again", glyph: "refresh", small: true, onclick: reload }),
            }),
          ]
        : []),
    );
    columns.hidden = problem !== null;
    if (problem) return;
    const device = picture?.devices.find((other) => other.path === picked) ?? null;
    if (picture) list.render({ picture, picked });
    plan.show({ picture, device, preset, note, busy: launching || run?.phase === "mounting" });
    if (device) preset = null;
  }

  // Only the latest reading is shown. The answer is handed back either way, to the mount that asked for it.
  async function read() {
    const mine = (ticket += 1);
    refresh.disabled = true;
    let found = null;
    let failure = null;
    try {
      found = await readPicture();
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      failure = error;
    }
    if (mine !== ticket) return found;
    refresh.disabled = false;
    picture = found;
    problem = failure;
    readAt = Date.now() / 1000;
    if (failure) keeper.spoil();
    settle();
    paint();
    return found;
  }

  async function mount(device: Wire.MountDevice, planned: MountPlan) {
    if (launching || run?.phase === "mounting") return;
    launching = true;
    paint();
    await runMount({
      activity, device, plan: planned, read,
      onPhase(next) {
        // A mount the person stopped waiting for does not come back when it ends.
        if (run !== next && next.phase !== "mounting") return;
        launching = false;
        run = next;
        paint();
        if (next.phase === "done" && !element.closest("[hidden]")) element.closest(".stage")?.scrollTo({ top: 0, behavior: "smooth" });
      },
    });
    launching = false;
    paint();
  }

  // Every finished task asks the pages to read again. A mount of this page's own reads the list itself when it ends, so that signal is let pass.
  const keeper = staleKeeper(element, () => (run?.phase === "mounting" ? picture : read()));
  // Devices come and go outside the app, so every visit reads them again. The list from the last visit stays up meanwhile, and what the view
  // was opened with is applied to the fresh one.
  arrive = () => {
    fresh = true;
    aimBackLink(back, origin, origin === MACHINE_HASH ? "Machine" : "Back");
    keeper.load();
  };
  paint();
  return { element, show: () => arrive() };
}
