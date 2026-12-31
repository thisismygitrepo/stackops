import { useState } from "react";
import { type DeviceOptions, type VolumeGroup, type VolumeRow, freeOn, slotsOf } from "./model";
import { icon } from "../../../../../scripts/dom";
import { button, glyphTile, pathChip, pill } from "../../../widgets";
import { SpaceMap } from "./space_map";
import { volumeRow } from "./volume_row";
import { PLACES, RANKED_TITLES, connectionOf, partsLine, size } from "./words";

const TAGS = { internal: "Internal", external: "External", image: "Disk image" };
const HEALTH = {
  good: ["check", "Healthy", "good", "The disk's own self-check reports no problem"],
  failing: ["alert", "Failing", "bad", "The disk's own self-check reports that it is failing. Copy what matters off it."],
};

function card(key: string, head: React.ReactNode, body: React.ReactNode) {
  return (
    <section key={key} className="devices-disk" data-disk={key}>
      {head}
      {body}
    </section>
  );
}

function rowList(rows: VolumeRow[], options: DeviceOptions, slots: Map<string, string> | null, pointed: string | null) {
  return <ul className="devices-rows">{rows.map(row => volumeRow(row, { ...options, pointed, slot: slots?.get(row.volume.id) }))}</ul>;
}

// The system parts of a disk as one line under its volumes. They stay out of the list until this line brings them in, and it takes them out again.
function partsFold(group: VolumeGroup, { handlers, view }: DeviceOptions, pointed: string | null) {
  const parts = group.volumes.filter(volume => volume.helper);
  const bytes = parts.reduce((sum, volume) => sum + (volume.pool === "" ? volume.size : (volume.used ?? 0)), 0);
  return (
    <button
      className={pointed === "parts" ? "devices-fold devices-pointed" : "devices-fold"}
      type="button"
      data-key="parts"
      title="What the system keeps on this disk for itself: start-up files, recovery, extra memory"
      aria-expanded={view.parts}
      onClick={handlers.toggleParts}
    >
      <i className="devices-dot" data-slot="quiet" />
      <span>{partsLine(parts.length, bytes)}</span>
      <em>
        {view.parts ? "Hide them" : "Show them"}
        {icon("down", 13)}
      </em>
    </button>
  );
}

// One disk: what it is, a bar of everything on it from end to end, then its volumes. Pointing at a stretch of the bar lights the row it
// stands for, and pointing at a row lights its stretch.
export function DiskCard({ group, rows, options }: { group: VolumeGroup; rows: VolumeRow[]; options: DeviceOptions }) {
  const [pointed, point] = useState<string | null>(null);
  const disk = group.disk!;
  const { view, handlers } = options;
  const slots = slotsOf(disk);
  const free = freeOn(disk);
  const health = disk.health !== "unknown" && HEALTH[disk.health];
  const eject =
    disk.can_eject &&
    (view.busy.has(disk.id) ? (
      <span className="devices-busy">
        <i className="ring" />
      </span>
    ) : (
      button({
        label: "Eject",
        glyph: "eject",
        small: true,
        title: disk.place === "image" ? "Close this disk image" : "Unmount everything on it so it can be unplugged",
        onclick: () => handlers.eject(group),
      })
    ));
  const head = (
    <header className="devices-disk-head">
      {glyphTile(PLACES[disk.place].glyph, PLACES[disk.place].hue, 44)}
      <div className="devices-disk-text">
        <h2>{group.title}</h2>
        <p>
          {pill(TAGS[disk.place], disk.place === "internal" ? "" : "accent")}
          {disk.place === "external" && connectionOf(disk) && pill(connectionOf(disk))}
          {disk.removable && pill("Removable")}
          {disk.solid_state && pill("Solid state")}
          {health && (
            <span className={`pill ${health[2]}`} title={health[3]}>
              {icon(health[0], 12)}
              {health[1]}
            </span>
          )}
          {disk.image_file && pathChip(disk.image_file)}
        </p>
      </div>
      <div className="devices-disk-sum">
        <strong className="num">{free === null ? size(disk.size) : `${size(free)} free`}</strong>
        <span>{free === null ? "in all" : `of ${size(disk.size)}`}</span>
      </div>
      {eject}
    </header>
  );
  const foldParts = view.term.trim() === "" && view.state === "all" && group.volumes.some(volume => volume.helper);
  return (
    <section
      className="devices-disk"
      data-disk={disk.id}
      onPointerOver={event => {
        const row = event.target instanceof Element && event.target.closest<HTMLElement>(".devices-row, .devices-fold");
        if (row) point(row.dataset.key ?? null);
      }}
      onPointerLeave={() => point(null)}
    >
      {head}
      <SpaceMap disk={disk} pointed={pointed} onPoint={point} />
      {rowList(rows, options, slots, pointed)}
      {foldParts && partsFold(group, options, pointed)}
    </section>
  );
}

export function sharesCard(group: VolumeGroup, rows: VolumeRow[], options: DeviceOptions) {
  const head = (
    <header className="devices-disk-head">
      {glyphTile(PLACES.network.glyph, PLACES.network.hue, 44)}
      <div className="devices-disk-text">
        <h2>{group.title}</h2>
        <p>
          <span className="dim">Folders on other computers that are mounted here.</span>
        </p>
      </div>
      <div className="devices-disk-sum">
        <strong className="num">{String(group.volumes.length)}</strong>
        <span>{group.volumes.length === 1 ? "share" : "shares"}</span>
      </div>
    </header>
  );
  return card(group.id, head, rowList(rows, options, null, null));
}

// Every volume in one list, whichever disk it is on, in the order asked for.
export function rankedCard(rows: VolumeRow[], options: DeviceOptions, order: keyof typeof RANKED_TITLES) {
  const head = (
    <header className="devices-disk-head">
      {glyphTile("chart", 252, 44)}
      <div className="devices-disk-text">
        <h2>{RANKED_TITLES[order]}</h2>
        <p>
          <span className="dim">Whichever disk it is on.</span>
        </p>
      </div>
      <div className="devices-disk-sum">
        <strong className="num">{String(rows.length)}</strong>
        <span>{rows.length === 1 ? "volume" : "volumes"}</span>
      </div>
    </header>
  );
  return card("ranked", head, rowList(rows, { ...options, ranked: true }, null, null));
}
