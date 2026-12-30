import type { Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { h, icon } from "../../../../../scripts/dom";
import { commandDetail } from "../../../data";
import { confirmAction } from "../../../overlays";
import { button, field, segmented, textBox } from "../../../widgets";
import { card, cardHead, fill, reason } from "../kit";
import { PATHS } from "../words";
import { createAddressBox, type WarpActions } from "./kit";

// One try of the command, in the order it does things (`address_switch.py`).
const STEPS = [["trash", "Leave", "Deletes this machine's WARP registration"], ["plus", "Register", "Signs it up again as a new device"], ["plug", "Connect", "Switches WARP on"], ["eye", "Look", "Asks which address the internet sees"]];
const STOPS: [string, string][] = [["any", "At any other address"], ["named", "Only at one I name"]];
// Why the command cannot work in a state of WARP, for the states in which it cannot.
const BLOCKED: Record<string, string> = {
  not_installed: "WARP is not installed on this machine. Connecting, at the top of this page, installs it.",
  daemon_down: "The WARP service is not running, so it cannot reconnect. Start it with Connect, at the top of this page.",
};

const wholeOf = (text: string) => (/^\d{1,3}$/.test(text.trim()) && Number(text) >= 1 ? Number(text) : null);
const secondsOf = (text: string) => (/^\d{1,3}(\.\d+)?$/.test(text.trim()) ? Number(text) : null);

// Getting another public address: `devops network cloudflare switch-public-ip` as a part of the WARP page. The command makes WARP register
// again and reconnect until the address the internet sees is another one, or one of those named. It runs as a task to watch; the page
// shows the address before and after. `launch` is the page's way to start a run and report on it.
export function createSwitchCard({ tools, launch }: WarpActions) {
  let standing = "";
  let address: string | null = null;
  let busy = false;
  let stop = "any";
  let defaults = { tries: 10, wait: 2 };

  const tries = textBox("", { inputmode: "numeric", "aria-label": "How many times to try", oninput: () => paint() });
  const wait = textBox("", { inputmode: "decimal", "aria-label": "Seconds to pause between steps", oninput: () => paint() });
  const triesHint = h("span", { class: "field-hint" });
  const waitHint = h("span", { class: "field-hint" });
  const stops = segmented(STOPS, (id) => {
    stop = id;
    stops.set(id);
    paint();
    if (id === "named") targets.input.focus();
  });
  stops.set(stop);
  const targets = createAddressBox({ purpose: "target", label: "Addresses to stop at", placeholder: "104.28.210.11, 104.28.212.40", rows: 2, listed: () => [], onChange: () => paint() });
  const named = field("Addresses to stop at", targets.element, "Public addresses, with commas, spaces or new lines between them. If the address is one of them already, nothing is changed.");
  const sentence = h("p", { class: "network-warpswitch-sentence" });
  const notes = h("div", { class: "network-notes" });
  const go = button({ label: "Get another address", glyph: "sync", tone: "primary", onclick: submit });
  const loop = h("span", { class: "network-warpswitch-loop" });
  const element = card(
    { class: "network-warpswitch" },
    cardHead("Get another address"),
    h("p", { class: "network-setup-lede", text: "Makes WARP register again and reconnect, then looks at the address the internet sees. It repeats that until the address is a different one." }),
    h("div", { class: "network-warpswitch-steps" }, h("ol", {}, STEPS.map(([glyph, title, detail]) => h("li", {}, h("i", {}, icon(glyph, 16)), h("strong", { text: title }), h("span", { text: detail })))), loop),
    h(
      "div",
      { class: "network-warpswitch-fields" },
      h("label", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: "Tries" })), tries, triesHint),
      h("label", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: "Pause between steps, in seconds" })), wait, waitHint),
      h("div", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: "When to stop" })), stops.element, h("span", { class: "field-hint", text: "Default: at any other address." })),
    ),
    named,
    sentence,
    notes,
    h("div", { class: "network-card-actions" }, button({ label: "All options", glyph: "sliders", title: "The command's own form", onclick: () => tools.open(PATHS.switchAddress, { plain: true }) }), go),
  );

  const read = () => ({ count: tries.value.trim() === "" ? defaults.tries : wholeOf(tries.value), pause: wait.value.trim() === "" ? defaults.wait : secondsOf(wait.value), ...targets.read() });

  function paint() {
    const { count, pause, send, wrong, pending } = read();
    const blocked = BLOCKED[standing];
    const wanted = stop === "named";
    named.hidden = !wanted;
    triesHint.textContent = count === null ? "A whole number, 1 or more." : `Default: ${defaults.tries}.`;
    waitHint.textContent = pause === null ? "A number of seconds, 0 or more." : `Default: ${defaults.wait}.`;
    triesHint.classList.toggle("network-warpswitch-wrong", count === null);
    waitHint.classList.toggle("network-warpswitch-wrong", pause === null);
    loop.replaceChildren(icon("refresh", 14), h("span", { text: count === null ? "Repeated until it works" : count === 1 ? "Done once" : `Repeated up to ${count} times` }));
    const pauses = pause === null ? "" : 2 * pause === 1 ? "1 second" : `${(2 * pause).toLocaleString()} seconds`;
    const waiting = count === null || pause === null ? "" : `${count === 1 ? "One try, with" : `Up to ${count} tries, each with`} ${pauses} of pauses on top of the time WARP takes to register and connect.`;
    const ending = wanted ? (send.length ? `It stops as soon as the address is ${send.length === 1 ? send[0] : `one of the ${send.length} you named`}.` : "Name at least one address to stop at.") : address ? `It stops at the first address that is not ${address}.` : "It stops at the first address that differs from the one now.";
    sentence.textContent = `${waiting} ${ending}`.trim();
    fill(
      notes,
      blocked && reason(blocked),
      !blocked && reason("Each try disconnects WARP, so connections that are open can drop. A machine enrolled in an organisation's Zero Trust can lose that enrolment, because the command deletes the registration and makes a plain one."),
      !blocked && standing === "disconnected" && reason("WARP is off now. This switches it on."),
    );
    for (const control of [tries, wait, targets.input]) control.disabled = Boolean(blocked);
    go.disabled = busy || Boolean(blocked) || count === null || pause === null || (wanted && (pending || wrong > 0 || send.length === 0));
  }

  async function submit() {
    const { count, pause, send } = read();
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
      kind: "switch", title: "Get another address", emoji: "🔁", interactive: false, tries: count,
      arguments: [...PATHS.switchAddress.split(" "), ...(count === defaults.tries ? [] : ["--max-trials", String(count)]), ...(pause === defaults.wait ? [] : ["--wait", String(pause)]), ...wanted.flatMap((ip) => ["--target-ip", ip])],
    });
  }

  // The defaults are the command's own, read from it so the card follows a change there.
  commandDetail(PATHS.switchAddress).then(({ parameters }) => {
    const found = Object.fromEntries((parameters ?? []).map((spec) => [spec.name, Number(spec.default)]));
    defaults = { tries: found.max_trials || defaults.tries, wait: Number.isFinite(found.wait_seconds) ? found.wait_seconds : defaults.wait };
    tries.placeholder = String(defaults.tries);
    wait.placeholder = String(defaults.wait);
    paint();
  }, () => {});
  paint();

  return {
    element,
    paint(next: { standing: Wire.WarpStanding; address: string | null; busy: boolean }) {
      ({ standing, address, busy } = next);
      paint();
    },
    adopt(preset: Preset) {
      if (preset?.max_trials) tries.value = String(preset.max_trials);
      if (preset?.wait_seconds !== undefined && preset.wait_seconds !== "") wait.value = String(preset.wait_seconds);
      const wanted = [preset?.target_ip ?? []].flat().join(", ");
      if (wanted) {
        stop = "named";
        stops.set(stop);
        targets.set(wanted);
      }
      paint();
    },
    focus: () => element.scrollIntoView({ block: "start", behavior: "smooth" }),
  };
}
