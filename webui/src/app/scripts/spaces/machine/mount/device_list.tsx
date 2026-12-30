import { useState } from "react";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { Search, Segments } from "../../../controls";
import { button, notice, skeleton } from "../../../widgets";
import { plural } from "../../../words";
import { deviceRow } from "./device_row";
import { arrange } from "./model";
import { SORTS, STATES, STATE_ORDER, STUCK, isStuck } from "./words";

type DeviceListProps = { picture: Wire.MountPicture | null; picked: string; onPick(device: Wire.MountDevice): void; onRefresh(): void };

export function DeviceList({ picture, picked, onPick, onRefresh }: DeviceListProps) {
  const [filter, setFilter] = useState<Wire.DeviceState | "all">("all");
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>("state");
  const [text, setText] = useState("");
  const [folded, setFolded] = useState<boolean | null>(null);
  const term = text.trim().toLowerCase();
  const devices = picture?.devices ?? [];
  const listed = arrange(devices, { filter, sort, term });
  const choices = [["all", "Everything"], ...STATE_ORDER.map(id => [id, STATES[id].group] as const)] as const;
  const tally = (id: Wire.DeviceState | "all") => (id === "all" ? devices.length : devices.filter(device => device.state === id).length);
  const clear = () => {
    setFilter("all");
    setText("");
  };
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
  const again = button({ label: "Refresh", glyph: "refresh", small: true, onclick: onRefresh });

  function grouped() {
    const [ready, mounted, blocked] = STATE_ORDER.map(id => listed.filter(device => device.state === id));
    const stuck = blocked.filter(isStuck);
    const never = blocked.filter(device => !isStuck(device));
    const waiting = devices.some(device => device.state === "ready" || isStuck(device));
    const open = filter === "blocked" || Boolean(term) || !(folded ?? Boolean(ready.length || mounted.length || stuck.length));
    return (
      <>
        {!waiting &&
          !term &&
          filter !== "mounted" &&
          filter !== "blocked" &&
          notice({
            glyph: "plug",
            title: "Nothing is waiting to be mounted",
            body: "Everything attached is mounted already or cannot be mounted here. Plug a device in, then refresh.",
            action: again,
          })}
        {group(STATES.ready.group, ready)}
        {group(STUCK.group, stuck)}
        {group(STATES.mounted.group, mounted)}
        {never.length > 0 && (
          <details className="fold mount-quiet" open={open}>
            <summary onClick={() => setFolded(open)}>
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
      <header className="mount-card-head">
        <b className="mount-step">1</b>
        <h2>Choose a device</h2>
        <span className="count">
          {devices.length > 0 && (
            <>
              {listed.length !== devices.length && listed.length + " of "}
              {plural(devices.length, "device")}
            </>
          )}
        </span>
      </header>
      <div className="mount-tools">
        <div className="chip-row">
          {choices.map(([id, label]) => (
            <button className="chip-button" type="button" key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
              <span>{label}</span>
              <b>{tally(id)}</b>
            </button>
          ))}
        </div>
        <span className="spacer" />
        <Segments options={SORTS} chosen={sort} onPick={setSort} />
        <Search label="Find a device" text={text} change={setText} />
      </div>
      <div className="mount-list">
        {!picture
          ? skeleton(4, "row")
          : !devices.length
            ? notice({
                glyph: "database",
                title: "No storage devices found",
                body: "This machine lists no disks at all. Plug one in, then refresh.",
                action: again,
              })
            : !listed.length
              ? notice({
                  glyph: "search",
                  title: "Nothing matches",
                  body: "No device fits the filter and the search.",
                  action: button({ label: "Show everything", small: true, onclick: clear }),
                })
              : sort === "state"
                ? grouped()
                : rows(listed)}
      </div>
    </section>
  );
}
