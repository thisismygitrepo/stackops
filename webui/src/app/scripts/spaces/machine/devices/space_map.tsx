import { type Stretch, stretchesOf } from "./model";
import type * as Wire from "../../../../../api/contracts";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { share, size, volumeName } from "./words";

const TIP_GAP = 10;
type Tip = { target: HTMLElement; amount: string; label: string };

function Tooltip({ target, amount, label }: Tip) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<React.CSSProperties>();
  useLayoutEffect(() => {
    const tip = ref.current!;
    const box = target.getBoundingClientRect();
    const width = tip.offsetWidth;
    setPosition({
      left: Math.max(12, Math.min(box.left + box.width / 2 - width / 2, window.innerWidth - width - 12)),
      top: Math.max(12, box.top - tip.offsetHeight - TIP_GAP),
    });
  }, [target, amount, label]);
  return createPortal(
    <div ref={ref} className="devices-tip" role="tooltip" style={position}>
      <strong>{amount}</strong>
      <span>{label}</span>
    </div>,
    document.body,
  );
}

function readout(stretch: Stretch, disk: Wire.StorageDisk) {
  const of = share(stretch.bytes, disk.size);
  if (stretch.kind === "used") return [size(stretch.bytes), `${volumeName(stretch.volume)} · ${of} of this disk`];
  if (stretch.kind === "room")
    return stretch.volume.used === null
      ? [size(stretch.bytes), `${volumeName(stretch.volume)} · not mounted, so how full it is does not show`]
      : [`${size(stretch.bytes)} free`, `in ${volumeName(stretch.volume)}`];
  if (stretch.kind === "parts") return [size(stretch.bytes), `System parts · ${of} of this disk`];
  if (stretch.kind === "free") return [`${size(stretch.bytes)} free`, `${of} of this disk`];
  return [size(stretch.bytes), "Not in use by any volume this computer can read"];
}

// A disk from end to end as one thin bar. The rows under it carry each volume's name and amounts beside a dot of the same colour, so the bar
// prints nothing itself; the line under it names the two things no row stands for. `onPoint` hears which volume a stretch belongs to while
// the pointer or the keyboard is on it, and null when it leaves.
export function SpaceMap({ disk, pointed, onPoint }: { disk: Wire.StorageDisk; pointed: string | null; onPoint(key: string | null): void }) {
  const [tip, setTip] = useState<Tip>();
  const stretches = stretchesOf(disk);
  const total = stretches.reduce((sum, stretch) => sum + stretch.bytes, 0);
  const marks = stretches.map(stretch => {
    const [amount, label] = readout(stretch, disk);
    const key = stretch.volume ? stretch.volume.id : stretch.kind;
    const enter = (event: React.SyntheticEvent<HTMLElement>) => {
      setTip({ target: event.currentTarget, amount, label });
      onPoint(key);
    };
    const leave = () => {
      setTip(undefined);
      onPoint(null);
    };
    return (
      <i
        key={key + "." + stretch.kind}
        className={`devices-stretch ${stretch.kind}${key === pointed ? " devices-pointed" : ""}`}
        data-slot={stretch.slot}
        data-key={key}
        style={{ "--part": (stretch.bytes / total).toFixed(6) } as React.CSSProperties}
        tabIndex={0}
        role="img"
        aria-label={`${label}: ${amount}`}
        onPointerEnter={enter}
        onPointerLeave={leave}
        onFocus={enter}
        onBlur={leave}
      />
    );
  });
  const amountOf = (kind: string) => stretches.filter(stretch => stretch.kind === kind).reduce((sum, stretch) => sum + stretch.bytes, 0);
  const legend = [
    ["parts", "System parts"],
    ["free", "Free"],
    ["blank", "Not in use"],
  ].filter(([kind]) => amountOf(kind) > 0);
  return (
    <div className="devices-map">
      <div className="devices-bar">{marks}</div>
      {tip && <Tooltip {...tip} />}
      {legend.length > 0 && (
        <p className="devices-legend">
          {legend.map(([kind, label]) => (
            <span key={kind}>
              <i className={`devices-key ${kind}`} />
              {label} <b className="num">{size(amountOf(kind))}</b>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
