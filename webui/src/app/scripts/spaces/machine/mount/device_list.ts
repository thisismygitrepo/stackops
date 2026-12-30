import type * as Wire from "../../../../../api/contracts";
import { h, icon } from "../../../../../scripts/dom";
import { rise } from "../../../motion";
import { button, notice, searchInput, segmented, skeleton } from "../../../widgets";
import { plural } from "../../../words";
import { deviceRow } from "./device_row";
import { arrange } from "./model";
import { SORTS, STATES, STATE_ORDER, STUCK, isStuck } from "./words";

// The first step: every device the command lists, with filters by state, a search and three orders. `render({ picture, picked })` draws it.
type DeviceList = { picture: Wire.MountPicture; picked: string };

export function createDeviceList({ onPick, onRefresh }: { onPick(device: Wire.MountDevice): void; onRefresh(): void }) {
  let filter: Wire.DeviceState | "all" = "all";
  let sort: typeof SORTS[number][0] = "state";
  let term = "";
  // Whether the devices that cannot be mounted are folded away. Until the person opens or closes the fold, they are when there is something else to look at.
  let folded: boolean | null = null;
  let shown: DeviceList | null = null;

  const chips = h("div", { class: "chip-row" });
  const count = h("span", { class: "count" });
  const body = h("div", { class: "mount-list" }, skeleton(4, "row"));
  const search = searchInput({
    placeholder: "Find a device",
    oninput: (value) => {
      term = value.trim().toLowerCase();
      paint();
    },
  });
  const order = segmented(SORTS, (id) => {
    sort = id;
    paint();
  });
  const element = h(
    "section",
    { class: "mount-card mount-devices" },
    h("header", { class: "mount-card-head" }, h("b", { class: "mount-step", text: "1" }), h("h2", { text: "Choose a device" }), count),
    h("div", { class: "mount-tools" }, chips, h("span", { class: "spacer" }), order.element, search.element),
    body,
  );

  function clear() {
    filter = "all";
    term = "";
    search.input.value = "";
    paint();
  }

  const rows = (devices: Wire.MountDevice[]) => h("ul", { class: "mount-rows" }, devices.map((device) => deviceRow({ device, picture: shown!.picture, picked: device.path === shown!.picked, term, onPick })));
  const group = (title: string, devices: Wire.MountDevice[]) => devices.length > 0 && h("section", { class: "mount-group" }, h("h3", {}, title, h("b", { text: String(devices.length) })), rows(devices));

  function grouped(listed: Wire.MountDevice[], all: Wire.MountDevice[]) {
    const of = (id: Wire.DeviceState) => listed.filter((device) => device.state === id);
    const [ready, mounted, blocked] = STATE_ORDER.map(of);
    const stuck = blocked.filter(isStuck);
    const never = blocked.filter((device) => !isStuck(device));
    const waiting = all.some((device) => device.state === "ready" || isStuck(device));
    const idle =
      !waiting && term === "" && filter !== "mounted" && filter !== "blocked" &&
      notice({ glyph: "plug", title: "Nothing is waiting to be mounted", body: "Everything attached is mounted already or cannot be mounted here. Plug a device in, then refresh.", action: button({ label: "Refresh", glyph: "refresh", small: true, onclick: onRefresh }) });
    const open = filter === "blocked" || term !== "" || !(folded ?? (ready.length > 0 || mounted.length > 0 || stuck.length > 0));
    // The click is heard before the fold moves, so what it reads is the state being left.
    const summary = h("summary", { onclick: () => (folded = quiet.open) }, icon("chevron", 14), h("span", { text: STATES.blocked.group }), h("b", { text: String(never.length) }));
    const quiet = h("details", { class: "fold mount-quiet", open }, summary, rows(never));
    return [idle, group(STATES.ready.group, ready), group(STUCK.group, stuck), group(STATES.mounted.group, mounted), never.length > 0 && quiet];
  }

  function paint() {
    if (!shown) return;
    const { devices } = shown.picture;
    const tally = (id: Wire.DeviceState | "all") => (id === "all" ? devices.length : devices.filter((device) => device.state === id).length);
    chips.replaceChildren(
      ...([["all", "Everything"], ...STATE_ORDER.map((id) => [id, STATES[id].group] as const)] as const).map(([id, label]) =>
        h(
          "button",
          {
            class: "chip-button", type: "button", "aria-pressed": String(filter === id),
            onclick: () => {
              filter = id;
              paint();
            },
          },
          h("span", { text: label }), h("b", { text: String(tally(id)) }),
        ),
      ),
    );
    order.set(sort);
    const listed = arrange(devices, { filter, sort, term });
    count.textContent = devices.length === 0 ? "" : listed.length === devices.length ? plural(devices.length, "device") : `${listed.length} of ${plural(devices.length, "device")}`;
    if (devices.length === 0) {
      body.replaceChildren(notice({ glyph: "database", title: "No storage devices found", body: "This machine lists no disks at all. Plug one in, then refresh.", action: button({ label: "Refresh", glyph: "refresh", small: true, onclick: onRefresh }) }));
    } else if (listed.length === 0) {
      body.replaceChildren(notice({ glyph: "search", title: "Nothing matches", body: "No device fits the filter and the search.", action: button({ label: "Show everything", small: true, onclick: clear }) }));
    } else {
      body.replaceChildren(...(sort === "state" ? grouped(listed, devices) : [rows(listed)]).filter((row) => row !== false));
    }
  }

  return {
    element,
    render(next: DeviceList) {
      const first = shown === null;
      shown = next;
      paint();
      if (first) rise(body, ".mount-row");
    },
    // The filters are let go, so a device the view was opened for is in sight whatever was set before.
    showAll: clear,
  };
}
