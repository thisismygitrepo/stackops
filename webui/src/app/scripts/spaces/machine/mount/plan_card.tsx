import { useState } from "react";
import { Button } from "../../../controls";
import { type MountChoice, type MountPlan, type MountNote, formPreset, planOf, startingChoice, titleOf } from "./model";
import type * as Wire from "../../../../../api/contracts";
import type { AppContext, Preset } from "../../../context";
import { icon } from "../../../../../scripts/dom";
import { glyphTile, pathChip } from "../../../widgets";
import { More } from "./plan_more";
import { Where } from "./plan_place";
import { MOUNT_PATH, READ_ONLY_OFF, STATES, asksLine, fileSystemName, isStuck, sizeText } from "./words";

type PlanActions = { tools: AppContext["tools"]; onMount(device: Wire.MountDevice, plan: MountPlan): void };
type Panel = {
  picture: Wire.MountPicture | null;
  device: Wire.MountDevice | null;
  preset: Preset | null;
  note: MountNote | null;
  busy: boolean;
};

const STEPS = ["Choose a device from the list", "Say where it should appear", "Mount it"];
const NAME_LIMIT = 22;

// What the card shows while no device is chosen: the three steps, under a line that says where things stand.
function idle({ picture, note }: Pick<Panel, "picture" | "note">) {
  const waiting = picture ? picture.devices.filter(device => device.state === "ready").length : 0;
  const stuck = picture ? picture.devices.filter(isStuck).length : 0;
  const lead = !picture
    ? ["Looking for devices…", "Reading what is attached to this machine."]
    : note
      ? [note.title, note.body]
      : waiting > 0
        ? ["Choose a device", "Pick one from the list. The choices for it show up here."]
        : stuck > 0
          ? ["Nothing can be mounted yet", `${stuck === 1 ? "One device needs" : `${stuck} devices need`} something first. The list says what.`]
          : ["No device chosen", "Once something can be mounted, choose it in the list. The choices for it show up here."];
  return (
    <div className="mount-idle">
      <span className="mount-idle-glyph">{icon("plug", 26)}</span>
      <h2>{lead[0]}</h2>
      <p>{lead[1]}</p>
      <ol className="mount-steps">
        {STEPS.map((text, index) => (
          <li key={text}>
            <b className="mount-step">{String(index + 1)}</b>
            <span>{text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// The plan for one device: where it goes, read-only or not, the rest under "More options", what will be asked for, and the button.
// The choices live here and start afresh for every device. `onMount(device, plan)` is called with the plan as it stands at the click.
export function PlanCard({ picture, device, preset, note, busy, tools, onMount }: Panel & PlanActions) {
  if (!device || !picture) return idle({ picture, note });
  const key = JSON.stringify([picture.system, picture.elevated, picture.letters, device]);
  return <Plan key={key} picture={picture} device={device} preset={preset ?? {}} busy={busy} tools={tools} onMount={onMount} />;
}
function Plan({
  picture,
  device,
  preset,
  tools,
  onMount,
  busy,
}: PlanActions & { picture: Wire.MountPicture; device: Wire.MountDevice; preset: Preset; busy: boolean }) {
  const [choice, setChoice] = useState(() => startingChoice(picture, device, preset));
  const change = (delta: Partial<MountChoice>) => setChoice(previous => ({ ...previous, ...delta }));
  const plan = planOf(picture, device, choice);
  const { system } = picture;
  const name = titleOf(device);
  const line = asksLine({ asks: plan.asks, withKey: plan.withKey, system, elevated: picture.elevated });
  const readOnly = (
    <button
      className="field toggle-row mount-read-only"
      type="button"
      role="switch"
      disabled={!plan.way.read_only}
      aria-checked={plan.readOnly}
      onClick={() => change({ readOnly: !choice.readOnly })}
    >
      <div>
        <span className="field-label">
          <span>Read-only</span>
        </span>
        <span className="field-hint">{plan.way.read_only ? "Nothing on the device can be changed while it is mounted." : READ_ONLY_OFF[system]}</span>
      </div>
      <i className="switch" />
    </button>
  );
  const where = <Where picture={picture} device={device} choice={choice} change={change} plan={plan} />;
  const more = (
    <More
      picture={picture}
      device={device}
      choice={choice}
      change={change}
      plan={plan}
      openForm={() => tools.open(MOUNT_PATH, { plain: true, preset: formPreset(device, plan) })}
    />
  );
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
