import { type DeviceView, type DeviceHandlers, type VolumeGroup, groupsOf, rowsOf } from "./devices/model";
import type * as Wire from "../../../../api/contracts";
import { useEffect, useRef, useState } from "react";
import { useVisibleInterval } from "../../hooks";
import { usePageRead, toggled } from "../read";
import type { PageProps } from "../../Panel";
import { Button, Search, Segments } from "../../controls";
import "../../../styles/machine_devices.css";
import { formatClock } from "../../../../scripts/dom";
import { request, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { recall, remember } from "../../memory";
import { backLink, toolButton } from "../../space_kit";
import { button, notice, skeleton } from "../../widgets";
import { createDeviceActions } from "./devices/actions";
import { DeviceList } from "./devices/list";
import { DeviceSummary } from "./devices/summary";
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
  const { data, error, loading, load, refresh, time } = usePageRead(readDevices);
  const picture = data && !("unavailable" in data) ? data : null;
  const problem: StorageProblem | null = error
    ? { kind: "failed", message: error.message }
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
    showParts: () => setFilters({ ...filters, parts: true }),
    toggle: volume => setFilters({ ...filters, open: toggled(filters.open, volume.id) }),
    clearFilters: () => setFilters({ ...filters, place: "all", state: "all", term: "" }),
  };
  function chips(picture: Wire.StoragePicture) {
    const rows = rowsOf(groupsOf(picture)).filter(({ volume }) => view.parts || !volume.helper);
    const count = (place: VolumeGroup["place"]) => rows.filter(({ group }) => group.place === place).length;
    const offered = PLACE_ORDER.filter(place => ALWAYS_OFFERED.includes(place) || count(place) > 0 || view.place === place);
    const choices = [["all", "Everything", rows.length], ...offered.map(place => [place, PLACES[place].label, count(place)] as const)] as const;
    return (
      <div className="chip-row">
        {choices.map(([place, label, amount]) => (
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
        ))}
      </div>
    );
  }

  function paintProblem(problem: StorageProblem) {
    const again = button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh });
    const plain = button({ label: "Open the plain list", glyph: "terminal", small: true, onclick: () => tools.open(LIST_COMMAND, { plain: true }) });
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
    return notice({ glyph: "alert", tone: "bad", title: "The disks could not be read", body: problem.message, action: orRestart(plain, again) });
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
          <span className="devices-stamp">{time && "Read at " + formatClock(time / 1000)}</span>
          {agentButton(activity, { commands: [LIST_COMMAND, MOUNT_COMMAND] })}
          <Button
            glyph="terminal"
            title="The same devices the way the command line lists them"
            onClick={() => tools.open(LIST_COMMAND, { plain: true })}
          >
            Plain list
          </Button>
          {toolButton(tools, MOUNT_COMMAND, { label: "Mount a device", glyph: "plug" })}
          <Button glyph="refresh" disabled={loading} onClick={refresh}>
            Refresh
          </Button>
        </div>
      </header>
      {problem ? (
        paintProblem(problem)
      ) : !picture ? (
        <div className="devices-loading">{skeleton(3, "card")}</div>
      ) : (
        <>
          <DeviceSummary picture={picture} />
          {picture.disks.length + picture.shares.length > 0 && (
            <div className="devices-tools">
              <div>
                {chips(picture)}
                <button
                  className="mini-toggle"
                  type="button"
                  role="switch"
                  aria-checked={view.parts}
                  title="Also list what the system keeps for itself, such as start-up files, recovery and extra memory"
                  onClick={() => setFilters({ ...filters, parts: !view.parts })}
                >
                  <i className="switch" />
                  <span>System parts</span>
                </button>
                <span className="spacer" />
                <Search label="Find a disk or volume" text={view.term} change={term => setFilters({ ...filters, term })} />
              </div>
              <div>
                <Segments options={STATES} chosen={view.state} onPick={state => setFilters({ ...filters, state })} />
                <span className="spacer" />
                <Segments options={ORDERS} chosen={view.order} onPick={order => setFilters({ ...filters, order })} />
              </div>
            </div>
          )}
          <DeviceList picture={picture} platform={state.boot.platform} view={view} handlers={handlers} />
        </>
      )}
    </div>
  );
}
