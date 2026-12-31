import { useState } from "react";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { Search } from "../../../controls";
import { button, notice, skeleton } from "../../../widgets";
import { deviceRow } from "./device_row";
import { arrange } from "./model";
import { STATES, STATE_ORDER, STUCK, isStuck } from "./words";

type DeviceListProps = { picture: Wire.MountPicture | null; picked: string; onPick(device: Wire.MountDevice): void };
// From this many devices that could matter on, the list is long enough to be worth searching.
const MANY_DEVICES = 6;

// The devices in the order that matters for mounting: what can be mounted, what could be once something is put right, what is mounted, and
// last, folded away, what never can be.
export function DeviceList({ picture, picked, onPick }: DeviceListProps) {
  const [text, setText] = useState("");
  const [unfolded, setUnfolded] = useState(false);
  const term = text.trim().toLowerCase();
  const devices = picture?.devices ?? [];
  const listed = arrange(devices, term);
  const choosable = devices.some(device => device.state === "ready");
  const searchable = devices.filter(device => device.state !== "blocked" || isStuck(device)).length >= MANY_DEVICES || text !== "";
  const rows = (group: Wire.MountDevice[]) => (
    <ul className="mount-rows">{picture && group.map(device => deviceRow({ device, picture, picked: device.path === picked, term, onPick }))}</ul>
  );
  const group = (title: string, items: Wire.MountDevice[]) =>
    items.length > 0 && (
      <section className="mount-group">
        <h3>
          {title}
          <b>{items.length}</b>
        </h3>
        {rows(items)}
      </section>
    );

  function grouped() {
    const [ready, mounted, blocked] = STATE_ORDER.map(id => listed.filter(device => device.state === id));
    const stuck = blocked.filter(isStuck);
    const never = blocked.filter(device => !isStuck(device));
    const waiting = devices.some(device => device.state === "ready" || isStuck(device));
    const open = Boolean(term) || unfolded;
    return (
      <>
        {!waiting &&
          !term &&
          notice({
            glyph: "plug",
            title: "Nothing is waiting to be mounted",
            body: "Everything attached is mounted already or cannot be mounted here. A device that is plugged in shows up in this list.",
          })}
        {group(STATES.ready.group, ready)}
        {group(STUCK.group, stuck)}
        {group(STATES.mounted.group, mounted)}
        {never.length > 0 && (
          <details className="fold mount-quiet" open={open}>
            <summary
              onClick={event => {
                event.preventDefault();
                setUnfolded(!open);
              }}
            >
              {icon("chevron", 14)}
              <span>{STATES.blocked.group}</span>
              <b>{never.length}</b>
            </summary>
            {rows(never)}
          </details>
        )}
      </>
    );
  }
  return (
    <section className="mount-card mount-devices">
      {(choosable || searchable) && (
        <header className="mount-card-head">
          {choosable && (
            <>
              <b className="mount-step">1</b>
              <h2>Choose a device</h2>
            </>
          )}
          <span className="spacer" />
          {searchable && <Search label="Find a device" text={text} change={setText} />}
        </header>
      )}
      <div className="mount-list">
        {!picture
          ? skeleton(4, "row")
          : !devices.length
            ? notice({
                glyph: "database",
                title: "No storage devices found",
                body: "This machine lists no disks at all.",
              })
            : !listed.length
              ? notice({
                  glyph: "search",
                  title: "Nothing matches",
                  body: "No device fits what is typed.",
                  action: button({ label: "Show everything", small: true, onclick: () => setText("") }),
                })
              : grouped()}
      </div>
    </section>
  );
}
