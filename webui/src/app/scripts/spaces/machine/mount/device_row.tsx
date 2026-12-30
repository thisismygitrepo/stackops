import type * as Wire from "../../../../../api/contracts";
import { glyphTile, highlight, pathChip, pill } from "../../../widgets";
import { sittingOf, titleOf } from "./model";
import { STATES, STUCK, blockText, fileSystemName, isStuck, sizeText } from "./words";

const glyphOf = (device: Wire.MountDevice) =>
  device.encryption ? "lock" : device.block === "apfs_container" ? "layers" : device.kind === "disk" ? "server" : "database";

// The device's disk as a bar, cut where its parts are, with this one lit.
function diskMap(sitting: ReturnType<typeof sittingOf>) {
  return (
    <span className="mount-map" title={sitting.text} aria-hidden="true">
      {sitting.shares.map(({ share, own }, index) => (
        <i key={index} className={own ? "own" : ""} style={{ flexGrow: Math.max(share, 0.03) }} />
      ))}
    </span>
  );
}

// One device of the list. Only one that can be mounted is a control; the others say where they are mounted, or why they cannot be.
export function deviceRow({
  device,
  picture,
  picked,
  term,
  onPick,
}: {
  device: Wire.MountDevice;
  picture: Wire.MountPicture;
  picked: boolean;
  term: string;
  onPick(device: Wire.MountDevice): void;
}) {
  const state = STATES[device.state];
  const mark = isStuck(device) ? STUCK : state;
  const sitting = sittingOf(picture.devices, device);
  const facts = [fileSystemName(device), device.name && device.key, sitting.text].filter(Boolean).join(" · ");
  const parts = (
    <>
      <i className="mount-dot" />
      {glyphTile(glyphOf(device), state.hue, 38)}
      <span className="mount-text">
        <strong>{highlight(titleOf(device), term)}</strong>
        <span>{facts}</span>
        {device.state === "blocked" && <small>{blockText(device, picture.system)}</small>}
        {device.state === "mounted" && <span className="mount-at">at{pathChip(device.mounted_at)}</span>}
      </span>
      {diskMap(sitting)}
      <strong className="mount-size num">{sizeText(device) || "—"}</strong>
      <span className="mount-state">{pill(mark.label, mark.tone)}</span>
    </>
  );
  if (device.state !== "ready")
    return (
      <li key={device.path} className={`mount-row ${device.state}${isStuck(device) ? " stuck" : ""}`} data-key={device.key}>
        <div className="mount-row-main">{parts}</div>
      </li>
    );
  return (
    <li key={device.path} className={`mount-row ready${picked ? " picked" : ""}`} data-key={device.key}>
      <button className="mount-row-main" type="button" aria-pressed={picked} onClick={() => onPick(device)}>
        {parts}
      </button>
    </li>
  );
}
