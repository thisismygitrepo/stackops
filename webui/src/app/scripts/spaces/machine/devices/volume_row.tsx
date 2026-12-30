import { Button } from "../../../controls";
import { type DeviceHandlers, type DeviceOptions, type VolumeRow, fullness, handsOver, isMounted, pressureOf, sharingOf } from "./model";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { CLEANUP_HASH } from "../../../disk_cleanup_words";
import { button, copyChip, keyValue, pathChip, pill } from "../../../widgets";
import { PLACES, formatOf, roleOf, size, spaceSentence, volumeName, whyNoMount } from "./words";

const PRESSURE = { bad: "Almost full", warn: "Getting full" };
const flag = (glyph: string, text: string, tone: string, title: string) => (
  <span className={`pill ${tone}`} title={title}>
    {icon(glyph, 12)}
    {text}
  </span>
);

function usage(volume: Wire.StorageVolume, pressure: string) {
  const full = fullness(volume);
  if (!full || volume.used === null || volume.free === null)
    return (
      <div className="devices-usage">
        <span className="devices-figure">
          {volume.size > 0 && <strong className="num">{size(volume.size)}</strong>}
          <span className="dim">{isMounted(volume) ? "" : "not mounted"}</span>
        </span>
      </div>
    );
  const title = `${size(volume.used)} here${full.others > 0 ? ` · ${size(volume.size - volume.used - volume.free)} in other volumes` : ""} · ${size(volume.free)} free`;
  return (
    <div className={`devices-usage ${pressure}`}>
      <span className="devices-meter" title={title}>
        <i className="own" style={{ "--share": full.own } as React.CSSProperties} />
        {full.others > 0 && <i className="others" style={{ "--share": full.others } as React.CSSProperties} />}
      </span>
      <span className="devices-figure">
        <strong className="num">{`${size(volume.used)} used`}</strong>
        <span className="dim">{`${size(volume.free)} free`}</span>
      </span>
    </div>
  );
}

// The one thing to do with a volume from its row: mount it when it is not mounted, unmount it when this page may. A volume that cannot be
// mounted keeps the button, greyed out, with the reason on it.
function rowAction(volume: Wire.StorageVolume, { busy, platform, handlers }: { busy: boolean; platform: string; handlers: DeviceHandlers }) {
  if (busy)
    return (
      <span className="devices-busy">
        <i className="ring" />
      </span>
    );
  if (isMounted(volume))
    return (
      volume.actions.includes("unmount") &&
      button({ label: "Unmount", small: true, title: "Take it out of use without unplugging the disk", onclick: () => handlers.unmount(volume) })
    );
  if (volume.helper) return null;
  if (volume.actions.includes("mount"))
    return button({
      label: "Mount",
      glyph: "plug",
      tone: "primary",
      small: true,
      title: "Make its files reachable",
      onclick: () => handlers.mount(volume),
    });
  if (handsOver(volume))
    return button({
      label: "Mount…",
      glyph: "plug",
      tone: "primary",
      small: true,
      title: "Choose where and how to mount it",
      onclick: () => handlers.handOver(volume),
    });
  return (
    <Button glyph="plug" small disabled title={whyNoMount(volume, platform)}>
      Mount
    </Button>
  );
}

function detail({ volume, group }: VolumeRow, { platform, handlers }: Pick<DeviceOptions, "platform" | "handlers">) {
  const [formatName, formatNote] = formatOf(volume);
  const [, roleNote] = roleOf(volume);
  const blocked = !isMounted(volume) && !volume.helper && !volume.actions.includes("mount") && !handsOver(volume);
  return (
    <div className="devices-detail">
      {keyValue([
        ["What it is", [roleNote, volume.home && "Your home folder is on it."].filter(Boolean).join(" ")],
        ["Format", [formatName, formatNote].filter(Boolean).join(". ")],
        [
          "Mounted at",
          isMounted(volume) ? pathChip(volume.mount_point) : "Nowhere yet. It is connected, but its files cannot be reached until it is mounted.",
        ],
        [group.disk ? "Device" : "Shared from", copyChip(volume.device)],
        [
          "Space",
          volume.answering
            ? spaceSentence(volume, sharingOf(volume, group))
            : "The computer that shares it is not answering, so how full it is does not show.",
        ],
        ["Protection", volume.encrypted && (volume.locked ? "Encrypted and locked." : "Encrypted. Nothing on it can be read without its password.")],
        ["Writing", isMounted(volume) && volume.read_only && "Read-only. Nothing on it can be changed from this computer."],
        ["Mounting", blocked && whyNoMount(volume, platform)],
        ["On", group.disk && `${group.title}, ${size(group.disk.size)}`],
      ])}
      <div className="devices-more">
        {!isMounted(volume) &&
          volume.actions.includes("mount") &&
          handsOver(volume) &&
          button({
            label: "Mount somewhere else",
            glyph: "folder",
            small: true,
            title: "Choose the folder it is mounted in",
            onclick: () => handlers.handOver(volume),
          })}
        {volume.home && button({ label: "Free up space", glyph: "trash", small: true, onclick: () => (location.hash = CLEANUP_HASH) })}
      </div>
    </div>
  );
}

// One volume: what it is called, where it is mounted, how full it is, and the one thing to do with it. `slot` is the hue its stretch of the
// disk bar wears; a row with no bar over it (a share, or any row of a ranked list) leads with a small picture of where it lives instead.
export function volumeRow(
  row: VolumeRow,
  { slot, view, platform, handlers, ranked, pointed }: DeviceOptions & { slot?: string; pointed: string | null },
) {
  const { volume, group } = row;
  const pressure = pressureOf(volume);
  const open = view.open.has(volume.id);
  const kind = [formatOf(volume)[0], roleOf(volume)[0], ranked && group.disk && `on ${group.title}`].filter(Boolean).join(" · ");
  const label = open ? "Show less" : "More about it";
  const key = volume.helper ? "parts" : volume.id;
  const more = (
    <button
      className="icon-btn devices-toggle"
      type="button"
      aria-expanded={open}
      title={label}
      aria-label={label}
      onClick={() => handlers.toggle(volume)}
    >
      {icon("down")}
    </button>
  );
  const main = (
    <div className="devices-main" onClick={event => event.target instanceof Element && !event.target.closest("button, a") && handlers.toggle(volume)}>
      {slot ? <i className="devices-dot" data-slot={slot} /> : <span className="devices-glyph">{icon(PLACES[group.place].glyph, 15)}</span>}
      <div className="devices-name">
        <strong>{volumeName(volume)}</strong>
        <span className="devices-kind">
          <span>{kind}</span>
          {volume.home && flag("home", "Home folder", "accent", "Your home folder is on this volume")}
          {volume.encrypted &&
            flag(
              "lock",
              volume.locked ? "Locked" : "Encrypted",
              volume.locked ? "warn" : "",
              volume.locked ? "Encrypted, and not unlocked yet" : "Nothing on it can be read without its password",
            )}
          {isMounted(volume) && volume.read_only && flag("eye", "Read-only", "", "Nothing on it can be changed from this computer")}
          {pressure && volume.free !== null && flag("alert", PRESSURE[pressure], pressure, `${size(volume.free)} is left`)}
          {!volume.answering && flag("alert", "Not answering", "warn", "The computer that shares it does not respond")}
        </span>
      </div>
      <div className="devices-where">{isMounted(volume) ? pathChip(volume.mount_point) : pill("Not mounted")}</div>
      {usage(volume, pressure)}
      <div className="devices-actions">
        {rowAction(volume, { busy: view.busy.has(volume.id), platform, handlers })}
        {more}
      </div>
    </div>
  );
  return (
    <li
      key={volume.id}
      className={`devices-row${key === pointed ? " devices-pointed" : ""}${open ? " open" : ""}${volume.helper ? " helper" : ""}`}
      data-key={key}
    >
      {main}
      {open && detail(row, { platform, handlers })}
    </li>
  );
}
