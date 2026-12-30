import { type DeviceView, type DeviceHandlers, type VolumeGroup, groupsOf, rowsOf } from "./devices/model";
import type * as Wire from "../../../../api/contracts";
import type { AppContext } from "../../context";
import { watchWhileVisible, staleKeeper } from "../../data";
import "../../../styles/machine_devices.css";
import { formatClock, h } from "../../../../scripts/dom";
import { request, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { recall, remember } from "../../memory";
import { backLink, toolButton } from "../../space_kit";
import { button, notice, searchInput, segmented, skeleton } from "../../widgets";
import { createDeviceActions } from "./devices/actions";
import { createDeviceList } from "./devices/list";
import { hideTip } from "./devices/space_map";
import { createDeviceSummary } from "./devices/summary";
import { DEVICES_HASH, LIST_COMMAND, MOUNT_COMMAND, ORDERS, PLACES, PLACE_ORDER, STATES } from "./devices/words";
import { orRestart } from "../../server_restart";

type StorageUnavailable = { reason: "unsupported" | "tool_missing"; message: string };
type StorageProblem = ({ kind: "unavailable" } & StorageUnavailable) | { kind: "failed"; message: string };

const MEMORY_ID = "machine devices";
const WATCH_MILLISECONDS = 4000;
const ALWAYS_OFFERED = ["internal", "external"];

export function open() {
  location.hash = DEVICES_HASH;
}

// Storage devices: every disk of this machine with what is on it, read on arrival and again whenever a disk comes, goes, or is mounted.
export function createPart({ activity, tools }: AppContext) {
  const remembered = recall(MEMORY_ID);
  const view: DeviceView = {
    place: "all", state: "all", term: "", order: ORDERS.find(([id]) => id === remembered.get("order"))?.[0] ?? "disk", parts: remembered.get("parts") === "on",
    open: new Set(), busy: new Set(),
  };
  let picture: Wire.StoragePicture & { readAt: number } | null = null;
  let problem: StorageProblem | null = null;
  let ticket = 0;
  let entered = false;
  let watching = false;

  const keep = () => remember(MEMORY_ID, new Map([["order", view.order], ...(view.parts ? [["parts", "on"] as const] : [])]));
  const summary = createDeviceSummary();
  const chips = h("div", { class: "chip-row" });
  const search = searchInput({
    placeholder: "Find a disk or volume",
    oninput: (value) => {
      view.term = value;
      paint();
    },
  });
  const statePick = segmented(STATES, (id) => {
    view.state = id;
    paint();
  });
  const orderPick = segmented(ORDERS, (id) => {
    view.order = id;
    keep();
    paint();
  });
  const partsSwitch = h("button", { class: "mini-toggle", type: "button", role: "switch", title: "Also list what the system keeps for itself, such as start-up files, recovery and extra memory", onclick: () => setParts(!view.parts) }, h("i", { class: "switch" }), h("span", { text: "System parts" }));
  const toolbar = h("div", { class: "devices-tools" }, h("div", {}, chips, partsSwitch, h("span", { class: "spacer" }), search.element), h("div", {}, statePick.element, h("span", { class: "spacer" }), orderPick.element));
  const stamp = h("span", { class: "devices-stamp" });
  const refresh = button({ label: "Refresh", glyph: "refresh", onclick: () => keeper.load() });
  const problemHolder = h("div");

  function setParts(on: boolean) {
    view.parts = on;
    keep();
    paint();
  }

  const handlers: DeviceHandlers = {
    ...createDeviceActions({ tools, view, repaint: () => paint(), reload: () => keeper.load() }),
    showParts: () => setParts(true),
    toggle(volume) {
      if (!view.open.delete(volume.id)) view.open.add(volume.id);
      paint();
    },
    clearFilters() {
      Object.assign(view, { place: "all", state: "all", term: "" });
      search.input.value = "";
      paint();
    },
  };
  const list = createDeviceList(view, handlers);

  function paintChips(picture: Wire.StoragePicture) {
    const rows = rowsOf(groupsOf(picture)).filter(({ volume }) => view.parts || !volume.helper);
    const count = (place: VolumeGroup["place"]) => rows.filter(({ group }) => group.place === place).length;
    const offered = PLACE_ORDER.filter((place) => ALWAYS_OFFERED.includes(place) || count(place) > 0 || view.place === place);
    chips.replaceChildren(
      ...([["all", "Everything", rows.length], ...offered.map((place) => [place, PLACES[place].label, count(place)] as const)] as const).map(([id, label, amount]) =>
        h(
          "button",
          {
            class: "chip-button", type: "button", "aria-pressed": String(view.place === id),
            onclick: () => {
              view.place = id;
              paint();
            },
          },
          h("span", { text: label }),
          h("b", { text: String(amount) }),
        ),
      ),
    );
  }

  function paintProblem(problem: StorageProblem) {
    const again = button({ label: "Try again", glyph: "refresh", small: true, onclick: () => keeper.load() });
    const plain = button({ label: "Open the plain list", glyph: "terminal", small: true, onclick: () => tools.open(LIST_COMMAND, { plain: true }) });
    if (problem.kind === "unavailable") {
      // Nothing the command prints would work either, so the way forward is in the words, and Try again is there for after it was followed.
      const missing = problem.reason === "tool_missing";
      return notice({ glyph: "database", title: missing ? "A program this page needs is not installed" : "Disks cannot be listed on this system", body: `${problem.message}${missing ? " Install it, then try again." : ""}`, action: again });
    }
    return notice({ glyph: "alert", tone: "bad", title: "The disks could not be read", body: problem.message, action: orRestart(plain, again) });
  }

  function paint(entering = false) {
    hideTip();
    const ready = picture !== null;
    summary.element.hidden = problem !== null;
    toolbar.hidden = !ready;
    problemHolder.replaceChildren(...(problem ? [paintProblem(problem)] : []));
    list.element.hidden = problem !== null;
    stamp.textContent = picture ? `Read at ${formatClock(picture.readAt / 1000)}` : "";
    if (!picture) {
      if (!problem) list.element.replaceChildren(h("div", { class: "devices-loading" }, skeleton(3, "card")));
      return;
    }
    toolbar.hidden = picture.disks.length + picture.shares.length === 0;
    statePick.set(view.state);
    orderPick.set(view.order);
    partsSwitch.setAttribute("aria-checked", String(view.parts));
    summary.paint(picture);
    paintChips(picture);
    list.render(picture, state.boot.platform, entering);
  }

  // `quiet` is for the read the page starts by itself. A disk on its way out can be gone halfway through a read; that read fails, the list stays
  // as it was, and the next check a few seconds later reads again. A read someone asked for shows its failure.
  async function load(quiet = false) {
    const mine = (ticket += 1);
    refresh.disabled = true;
    try {
      const answer = await request<Wire.StoragePicture | { unavailable: StorageUnavailable }>("GET", "/api/machine/devices");
      if (mine !== ticket) return;
      picture = "unavailable" in answer ? null : { ...answer, readAt: Date.now() };
      problem = "unavailable" in answer ? { kind: "unavailable", ...answer.unavailable } : null;
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (mine !== ticket) return;
      if (!quiet || picture === null) {
        picture = null;
        problem = { kind: "failed", message: error.message };
        keeper.spoil();
      }
    }
    refresh.disabled = false;
    paint(!entered && picture !== null);
    entered = entered || picture !== null;
  }

  // The cheap check behind the page keeping itself current. It only runs while the page is in view and nothing is being worked on.
  // A check that gets no answer is left to the next one: a server that is gone is reported by whatever the person does next.
  async function watch() {
    if (watching || picture === null || view.busy.size > 0 || document.hidden || !element.isConnected || element.closest("[hidden]")) return;
    watching = true;
    const answer = await request<Pick<Wire.StoragePicture, "mark">>("GET", "/api/machine/devices/mark").catch(() => null);
    if (answer && picture !== null && answer.mark !== picture.mark) await keeper.load(true);
    watching = false;
  }

  const element = h(
    "div",
    { class: "devices", hidden: true },
    h(
      "header",
      { class: "view-head" },
      h("div", { class: "view-title" }, backLink("#/machine", "Machine"), h("h1", { text: "Storage devices" }), h("p", { text: "Every disk in this computer or plugged into it, what is on each one, and how much room is left." })),
      h("div", { class: "view-actions" }, stamp, agentButton(activity, { commands: [LIST_COMMAND, MOUNT_COMMAND] }), button({ label: "Plain list", glyph: "terminal", title: "The same devices the way the command line lists them", onclick: () => tools.open(LIST_COMMAND, { plain: true }) }), toolButton(tools, MOUNT_COMMAND, { label: "Mount a device", glyph: "plug" }), refresh),
    ),
    summary.element,
    toolbar,
    problemHolder,
    list.element,
  );
  const keeper = staleKeeper(element, load);
  watchWhileVisible(element, watch, WATCH_MILLISECONDS);
  paint();
  return {
    element,
    show() {
      keeper.ensure();
      watch();
    },
  };
}
