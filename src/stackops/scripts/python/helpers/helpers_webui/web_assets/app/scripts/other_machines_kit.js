import { h, toast } from "/assets/scripts/dom.js";
import { request } from "/assets/scripts/state.js";
import { confirmAction } from "./overlays.js";

const STYLES = "/assets/app/styles/other_machines.css";

// The switcher's stylesheet comes with its first use, not with the app's start. Whoever draws with it waits for it.
export function loadMachineStyles() {
  if (document.querySelector(`link[href="${STYLES}"]`)) return Promise.resolve();
  return new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));
}

// How long a web UI opened from another machine keeps running with no page open and no task running, in words.
export function lifetimeWords(seconds) {
  const [count, unit] = seconds >= 3600 ? [Number((seconds / 3600).toFixed(1)), "hour"] : [Number((seconds / 60).toFixed(1)), "minute"];
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

// A control that cannot be used right now stays in reach and says why: `card` shows `reason` while the control is pointed at, focused or
// pressed. With no reason the control simply does `onPress`.
export function lockable(control, reason, card, onPress) {
  if (!reason) {
    control.addEventListener("click", onPress);
    return control;
  }
  control.classList.add("locked");
  control.setAttribute("aria-disabled", "true");
  const show = () => {
    card.textContent = reason;
    card.hidden = false;
  };
  for (const event of ["pointerenter", "focus", "click"]) control.addEventListener(event, show);
  for (const event of ["pointerleave", "blur"]) control.addEventListener(event, () => (card.hidden = true));
  return control;
}

// What a connection that is not up is doing, in one sentence. `link` is what the server says about it (`describe_link`).
export function linkWords(link) {
  if (link.state !== "reconnecting" || !link.tries) return link.reason;
  const when = link.retry_in === null ? "now" : `in ${Math.ceil(link.retry_in)} s`;
  return `${link.reason} Connecting again: try ${link.attempt} of ${link.tries}, ${when}.`.trim();
}

// The two ways to let go of a machine from the list. Asking closes the list; what follows shows as a message, like any other.
async function act(machine, { path, title, body, confirm, tone, done }) {
  if (!(await confirmAction({ title, body, confirm, tone }))) return;
  await request("POST", `/api/other-machines/${path}`, { name: machine.name });
  toast(done, "info");
}

// `lifetime` is how long the web UI there keeps running unused, in words.
export function disconnectMachine(machine, lifetime) {
  if (machine.link.state === "stopped") {
    return act(machine, { path: "disconnect", title: `Disconnect ${machine.name}?`, confirm: "Disconnect", tone: "primary", done: `${machine.name} is disconnected.`, body: `Its web UI is stopped already. A tab that still shows ${machine.name} can then no longer start it again.` });
  }
  return act(machine, {
    path: "disconnect", title: `Disconnect ${machine.name}?`, confirm: "Disconnect", tone: "primary", done: `${machine.name} is disconnected. Its web UI keeps running there.`,
    body: `The connection is closed. The web UI on ${machine.name} and its tasks keep running, until ${lifetime} have passed with no page open and no task running.`,
  });
}

export function stopMachine(machine) {
  return act(machine, {
    path: "stop", title: `Stop the web UI on ${machine.name}?`, confirm: "Stop it", tone: "danger", done: `The web UI on ${machine.name} is stopped.`,
    body: "Its running tasks stop with it, and what its tasks printed is gone.",
  });
}
