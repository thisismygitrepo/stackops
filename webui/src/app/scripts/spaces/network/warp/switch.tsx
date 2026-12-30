import { useEffect, useState, type Ref } from "react";
import { Segments } from "../../../controls";
import type { Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { commandDetail } from "../../../data";
import { confirmAction } from "../../../overlays";
import { button, field, textBox } from "../../../widgets";
import { cardHead, reason } from "../kit";
import { PATHS } from "../words";
import { useAddressBox, type WarpActions } from "./kit";

// One try of the command, in the order it does things (`address_switch.py`).
const STEPS = [
  ["trash", "Leave", "Deletes this machine's WARP registration"],
  ["plus", "Register", "Signs it up again as a new device"],
  ["plug", "Connect", "Switches WARP on"],
  ["eye", "Look", "Asks which address the internet sees"],
];
const STOPS: [string, string][] = [
  ["any", "At any other address"],
  ["named", "Only at one I name"],
];
// Why the command cannot work in a state of WARP, for the states in which it cannot.
const BLOCKED: Record<string, string> = {
  not_installed: "WARP is not installed on this machine. Connecting, at the top of this page, installs it.",
  daemon_down: "The WARP service is not running, so it cannot reconnect. Start it with Connect, at the top of this page.",
};

const wholeOf = (text: string) => (/^\d{1,3}$/.test(text.trim()) && Number(text) >= 1 ? Number(text) : null);
const secondsOf = (text: string) => (/^\d{1,3}(\.\d+)?$/.test(text.trim()) ? Number(text) : null);

export function SwitchCard({
  tools,
  launch,
  busy,
  standing,
  address,
  preset,
  ref,
}: WarpActions & {
  busy: boolean;
  standing: Wire.WarpStanding;
  address?: string;
  preset: Preset;
  ref: Ref<HTMLElement>;
}) {
  const [defaults, setDefaults] = useState({ tries: 10, wait: 2 });
  const [tries, setTries] = useState("");
  const [wait, setWait] = useState("");
  const [stop, setStop] = useState("any");
  const { send, wrong, pending, set, box } = useAddressBox("target");
  useEffect(() => {
    if (preset.max_trials) setTries(String(preset.max_trials));
    if (preset.wait_seconds) setWait(String(preset.wait_seconds));
    const wanted = [preset.target_ip ?? []].flat().join(", ");
    if (wanted) {
      setStop("named");
      set(wanted);
    }
  }, [preset, set]);
  useEffect(() => {
    commandDetail(PATHS.switchAddress).then(
      ({ parameters }) => {
        const found = Object.fromEntries((parameters ?? []).map(spec => [spec.name, Number(spec.default)]));
        setDefaults({ tries: found.max_trials || 10, wait: Number.isFinite(found.wait_seconds) ? found.wait_seconds : 2 });
      },
      () => {},
    );
  }, []);
  const count = !tries.trim() ? defaults.tries : wholeOf(tries);
  const pause = !wait.trim() ? defaults.wait : secondsOf(wait);
  const blocked = BLOCKED[standing];
  const wanted = stop === "named";
  const pauses = pause === null ? "" : 2 * pause === 1 ? "1 second" : `${(2 * pause).toLocaleString()} seconds`;
  const waiting =
    count === null || pause === null
      ? ""
      : `${count === 1 ? "One try, with" : `Up to ${count} tries, each with`} ${pauses} of pauses on top of the time WARP takes to register and connect.`;
  const ending = wanted
    ? send.length
      ? `It stops as soon as the address is ${send.length === 1 ? send[0] : `one of the ${send.length} you named`}.`
      : "Name at least one address to stop at."
    : address
      ? `It stops at the first address that is not ${address}.`
      : "It stops at the first address that differs from the one now.";
  const disabled = busy || Boolean(blocked) || count === null || pause === null || (wanted && (pending || wrong > 0 || send.length === 0));

  async function submit() {
    if (busy || count === null || pause === null) return;
    const wanted = stop === "named" ? send : [];
    const agreed = await confirmAction({
      title: "Make WARP register again for another address?",
      body: `WARP's registration on this machine is deleted and made anew, up to ${count === 1 ? "once" : `${count} times`}, until the internet sees ${wanted.length ? (wanted.length === 1 ? wanted[0] : `one of ${wanted.join(", ")}`) : "another address"}. Open connections can drop each time, and an enrolment in an organisation's Zero Trust can be lost.`,
      confirm: "Get another address",
    });
    if (!agreed) return;
    // Only what differs from the command's defaults is passed on, so the task's line reads as short as the choice was.
    launch({
      kind: "switch",
      title: "Get another address",
      emoji: "🔁",
      interactive: false,
      tries: count,
      arguments: [
        ...PATHS.switchAddress.split(" "),
        ...(count === defaults.tries ? [] : ["--max-trials", String(count)]),
        ...(pause === defaults.wait ? [] : ["--wait", String(pause)]),
        ...wanted.flatMap(ip => ["--target-ip", ip]),
      ],
    });
  }

  return (
    <section className="network-card network-warpswitch" ref={ref}>
      {cardHead("Get another address")}
      <p className="network-setup-lede">
        Makes WARP register again and reconnect, then looks at the address the internet sees. It repeats that until the address is a different one.
      </p>
      <div className="network-warpswitch-steps">
        <ol>
          {STEPS.map(([glyph, title, detail]) => (
            <li key={title}>
              <i>{icon(glyph, 16)}</i>
              <strong>{title}</strong>
              <span>{detail}</span>
            </li>
          ))}
        </ol>
        <span className="network-warpswitch-loop">
          {icon("refresh", 14)}
          <span>{count === null ? "Repeated until it works" : count === 1 ? "Done once" : `Repeated up to ${count} times`}</span>
        </span>
      </div>
      <div className="network-warpswitch-fields">
        {field(
          "Tries",
          textBox(tries, { inputMode: "numeric", placeholder: String(defaults.tries), disabled: !!blocked, onChange: e => setTries(e.target.value) }),
          count === null ? "A whole number, 1 or more." : `Default: ${defaults.tries}.`,
        )}
        {field(
          "Pause between steps, in seconds",
          textBox(wait, { inputMode: "decimal", placeholder: String(defaults.wait), disabled: !!blocked, onChange: e => setWait(e.target.value) }),
          pause === null ? "A number of seconds, 0 or more." : `Default: ${defaults.wait}.`,
        )}
        <div className="field">
          <span className="field-label">When to stop</span>
          <Segments options={STOPS} chosen={stop} onPick={setStop} />
          <span className="field-hint">Default: at any other address.</span>
        </div>
      </div>
      {wanted &&
        field(
          "Addresses to stop at",
          box(!!blocked),
          "Public addresses, with commas, spaces or new lines between them. If the address is one of them already, nothing is changed.",
        )}
      <p className="network-warpswitch-sentence">
        {waiting} {ending}
      </p>
      <div className="network-notes">
        {blocked && reason(blocked)}
        {!blocked &&
          reason(
            "Each try disconnects WARP, so connections that are open can drop. A machine enrolled in an organisation's Zero Trust can lose that enrolment, because the command deletes the registration and makes a plain one.",
          )}
        {!blocked && standing === "disconnected" && reason("WARP is off now. This switches it on.")}
      </div>
      <div className="network-card-actions">
        {button({
          label: "All options",
          glyph: "sliders",
          title: "The command's own form",
          onclick: () => tools.open(PATHS.switchAddress, { plain: true }),
        })}
        {button({ label: "Get another address", glyph: "sync", tone: "primary", onclick: submit, disabled })}
      </div>
    </section>
  );
}
