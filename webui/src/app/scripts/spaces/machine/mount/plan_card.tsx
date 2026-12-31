import { useState } from "react";
import { Button } from "../../../controls";
import { type MountChoice, type MountPlan, planOf, startingChoice, titleOf } from "./model";
import type * as Wire from "../../../../../api/contracts";
import type { Preset } from "../../../context";
import { icon } from "../../../../../scripts/dom";
import { glyphTile, pathChip } from "../../../widgets";
import { More } from "./plan_more";
import { Where } from "./plan_place";
import { STATES, asksLine, fileSystemName, sizeText } from "./words";

type PlanActions = { onMount(device: Wire.MountDevice, plan: MountPlan): void };
type Panel = { picture: Wire.MountPicture | null; device: Wire.MountDevice | null; preset: Preset | null; busy: boolean };

const NAME_LIMIT = 22;

// What the card shows while no device is chosen. It is only there when the list holds more than one that can be.
const idle = (
  <div className="mount-idle">
    <span className="mount-idle-glyph">{icon("plug", 26)}</span>
    <h2>Choose a device</h2>
    <p>Where it goes and how it is mounted are chosen here.</p>
  </div>
);

// The plan for one device: where it goes, the choices this device has beyond that, what will be asked for, and the button.
// The choices live here and start afresh for every device. `onMount(device, plan)` is called with the plan as it stands at the click.
export function PlanCard({ picture, device, preset, busy, onMount }: Panel & PlanActions) {
  if (!device || !picture) return idle;
  const key = JSON.stringify([picture.system, picture.elevated, picture.letters, device]);
  return <Plan key={key} picture={picture} device={device} preset={preset ?? {}} busy={busy} onMount={onMount} />;
}
function Plan({ picture, device, preset, onMount, busy }: PlanActions & { picture: Wire.MountPicture; device: Wire.MountDevice; preset: Preset; busy: boolean }) {
  const [choice, setChoice] = useState(() => startingChoice(picture, device, preset));
  const change = (delta: Partial<MountChoice>) => setChoice(previous => ({ ...previous, ...delta }));
  const plan = planOf(picture, device, choice);
  const { system } = picture;
  const name = titleOf(device);
  const line = asksLine({ asks: plan.asks, withKey: plan.withKey, system, elevated: picture.elevated });
  // Only some ways of mounting can mount read-only. Where the chosen one cannot, the switch would do nothing and is left out.
  const readOnly = plan.way.read_only && (
    <button
      className="field toggle-row mount-read-only"
      type="button"
      role="switch"
      aria-checked={plan.readOnly}
      onClick={() => change({ readOnly: !choice.readOnly })}
    >
      <div>
        <span className="field-label">
          <span>Read-only</span>
        </span>
        <span className="field-hint">Nothing on the device can be changed while it is mounted.</span>
      </div>
      <i className="switch" />
    </button>
  );
  const where = <Where picture={picture} device={device} choice={choice} change={change} plan={plan} />;
  const more = <More picture={picture} device={device} choice={choice} change={change} plan={plan} />;
  const ask = (
    <p className={line.lock ? "mount-ask lock" : "mount-ask"}>
      {icon(line.lock ? "lock" : "check", 15)}
      <span>{line.text}</span>
    </p>
  );
  const go = (
    <Button primary glyph="plug" disabled={busy || plan.problems.length > 0} onClick={() => onMount(device, plan)}>
      {name.length <= NAME_LIMIT ? `Mount ${name}` : "Mount this device"}
    </Button>
  );
  const problem = <p className="mount-problem">{busy ? "" : (plan.problems[0] ?? "")}</p>;
  return (
    <div className="mount-plan-body">
      <header className="mount-plan-head">
        {glyphTile(device.encryption ? "lock" : device.kind === "disk" ? "server" : "database", STATES.ready.hue, 46)}
        <div>
          <h2>{name}</h2>
          <p>{[sizeText(device), fileSystemName(device)].filter(Boolean).join(" · ")}</p>
          {pathChip(device.path)}
        </div>
      </header>
      <section className="mount-plan-part">
        <h3>
          <b className="mount-step">2</b>Where it should appear
        </h3>
        {where}
        {readOnly}
        {more}
      </section>
      <section className="mount-plan-part">
        <h3>
          <b className="mount-step">3</b>Mount it
        </h3>
        {ask}
        {go}
        {problem}
      </section>
    </div>
  );
}
