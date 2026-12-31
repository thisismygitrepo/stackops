import { type DeviceView, type DeviceHandlers, type VolumeGroup, groupsOf, isMounted, rowsOf } from "./devices/model";
import type * as Wire from "../../../../api/contracts";
import { useEffect, useRef, useState } from "react";
import { useVisibleInterval } from "../../hooks";
import { usePageRead, toggled } from "../read";
import type { PageProps } from "../../Panel";
import { Search, Segments } from "../../controls";
import "../../../styles/machine_devices.css";
import { request, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { recall, remember } from "../../memory";
import { backLink, refreshButton } from "../../space_kit";
import { button, notice, skeleton } from "../../widgets";
import { createDeviceActions } from "./devices/actions";
import { DeviceList } from "./devices/list";
import { DeviceSummary } from "./devices/summary";
import { DEVICES_HASH, LIST_COMMAND, MOUNT_COMMAND, ORDERS, PLACES, PLACE_ORDER, STATES } from "./devices/words";
import { failureNotice } from "./failure";

type StorageUnavailable = { reason: "unsupported" | "tool_missing"; message: string };
type StorageProblem = ({ kind: "unavailable" } & StorageUnavailable) | { kind: "failed"; error: Error };

const MEMORY_ID = "machine devices";
const WATCH_MILLISECONDS = 4000;
// From this many volumes on, the list is long enough to be worth searching and putting in another order.
const MANY_VOLUMES = 6;

export function open() {
  location.hash = DEVICES_HASH;
}

// Storage devices: every disk of this machine with what is on it, read on arrival and again whenever a disk comes, goes, or is mounted.
const readDevices = (signal: AbortSignal) =>
  request<Wire.StoragePicture | { unavailable: StorageUnavailable }>("GET", "/api/machine/devices", undefined, signal);

function initialView(): Omit<DeviceView, "busy"> {
  const remembered = recall(MEMORY_ID);
  return {
    place: "all",
    state: "all",
    term: "",
    order: ORDERS.find(([id]) => id === remembered.get("order"))?.[0] ?? "disk",
    parts: remembered.get("parts") === "on",
    open: new Set(),
  };
}

export function Page({ context: { activity, tools } }: PageProps) {
  const [filters, setFilters] = useState(initialView);
  const [busy, setBusy] = useState(new Set<string>());
  const view = { ...filters, busy };
  const { data, error, loading, load, refresh } = usePageRead(readDevices);
  const picture = data && !("unavailable" in data) ? data : null;
  const problem: StorageProblem | null = error
    ? { kind: "failed", error }
    : data && "unavailable" in data
      ? { kind: "unavailable", ...data.unavailable }
      : null;
  useEffect(() => {
    remember(MEMORY_ID, new Map([["order", filters.order], ...(filters.parts ? [["parts", "on"] as const] : [])]));
  }, [filters.order, filters.parts]);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  useVisibleInterval(
    async () => {
      if (!picture || busy.size > 0 || loading || pending.current) return;
      const { signal } = (pending.current = new AbortController());
      const answer = await request<Pick<Wire.StoragePicture, "mark">>("GET", "/api/machine/devices/mark", undefined, signal).catch(() => null);
      pending.current = null;
      if (!signal.aborted && answer && answer.mark !== picture.mark) await load(true);
    },
    picture ? WATCH_MILLISECONDS : null,
  );
  const handlers: DeviceHandlers = {
    ...createDeviceActions({ tools, busy, setBusy, reload: refresh }),
    toggleParts: () => setFilters({ ...filters, parts: !filters.parts }),
    toggle: volume => setFilters({ ...filters, open: toggled(filters.open, volume.id) }),
    clearFilters: () => setFilters({ ...filters, place: "all", state: "all", term: "" }),
  };
  // Each control is there only while it can change what is listed: one disk with two volumes needs none of them.
  function toolbar(picture: Wire.StoragePicture) {
    const rows = rowsOf(groupsOf(picture)).filter(({ volume }) => view.parts || !volume.helper);
    const count = (place: VolumeGroup["place"]) => rows.filter(({ group }) => group.place === place).length;
    const offered = PLACE_ORDER.filter(place => count(place) > 0 || view.place === place);
    const mounted = rows.filter(({ volume }) => isMounted(volume)).length;
    const many = rows.length >= MANY_VOLUMES;
    const places = (offered.length > 1 || view.place !== "all") && (
      <div className="chip-row">
        {([["all", "Everything", rows.length], ...offered.map(place => [place, PLACES[place].label, count(place)] as const)] as const).map(
          ([place, label, amount]) => (
            <button
              key={place}
              className="chip-button"
              type="button"
              aria-pressed={view.place === place}
              onClick={() => setFilters({ ...filters, place })}
            >
              <span>{label}</span>
              <b>{amount}</b>
            </button>
          ),
        )}
      </div>
    );
    const states = ((mounted > 0 && mounted < rows.length) || view.state !== "all") && (
      <Segments options={STATES} chosen={view.state} onPick={state => setFilters({ ...filters, state })} />
    );
    const order = (many || view.order !== "disk") && <Segments options={ORDERS} chosen={view.order} onPick={order => setFilters({ ...filters, order })} />;
    const search = (many || view.term !== "") && (
      <Search label="Find a disk or volume" text={view.term} change={term => setFilters({ ...filters, term })} />
    );
    const row = (left: React.ReactNode, right: React.ReactNode) =>
      (left || right) && (
        <div>
          {left}
          <span className="spacer" />
          {right}
        </div>
      );
    return (
      (places || states || order || search) && (
        <div className="devices-tools">
          {row(places, search)}
          {row(states, order)}
        </div>
      )
    );
  }

  function paintProblem(problem: StorageProblem) {
    const again = button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh });
    if (problem.kind === "unavailable") {
      // Nothing the command prints would work either, so the way forward is in the words, and Try again is there for after it was followed.
      const missing = problem.reason === "tool_missing";
      return notice({
        glyph: "database",
        title: missing ? "A program this page needs is not installed" : "Disks cannot be listed on this system",
        body: `${problem.message}${missing ? " Install it, then try again." : ""}`,
        action: again,
      });
    }
    return failureNotice({ title: "The disks could not be read", plain: "The system did not answer when asked for its disks.", error: problem.error, retry: refresh });
  }

  return (
    <div className="devices">
      <header className="view-head">
        <div className="view-title">
          {backLink("#/machine", "Machine")}
          <h1>Storage devices</h1>
          <p>Every disk in this computer or plugged into it, what is on each one, and how much room is left.</p>
        </div>
        <div className="view-actions">
          {agentButton(activity, { commands: [LIST_COMMAND, MOUNT_COMMAND] })}
          {refreshButton(refresh)}
        </div>
      </header>
      {problem ? (
        paintProblem(problem)
      ) : !picture ? (
        <div className="devices-loading">{skeleton(3, "card")}</div>
      ) : (
        <>
          <DeviceSummary picture={picture} />
          {toolbar(picture)}
          <DeviceList picture={picture} platform={state.boot.platform} view={view} handlers={handlers} />
        </>
      )}
    </div>
  );
}
