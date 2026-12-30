import "../styles/other_machines.css";
import type { LinkView, MachineRow } from "../../api/contracts";
import { toast } from "../../scripts/dom";
import { request } from "../../scripts/state";
import { confirmAction } from "./overlays";

type Action = {
  path: "disconnect" | "stop";
  title: string;
  body: string;
  confirm: string;
  tone: "primary" | "danger";
  done: string;
};

export const STATE_PILLS = {
  connected: ["Connected", "good"], reconnecting: ["Connecting again", "warn"], lost: ["Connection lost", "bad"], stopped: ["Stopped", ""],
} as const satisfies Record<LinkView["state"], readonly [string, string]>;

export function lifetimeWords(seconds: number) {
  const [count, unit] = seconds >= 3600 ? [Number((seconds / 3600).toFixed(1)), "hour"] : [Number((seconds / 60).toFixed(1)), "minute"];
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

export function linkWords(link: LinkView) {
  if (link.state !== "reconnecting" || !link.tries) return link.reason;
  const when = link.retry_in === null ? "now" : `in ${Math.ceil(link.retry_in)} s`;
  return `${link.reason} Connecting again: try ${link.attempt} of ${link.tries}, ${when}.`.trim();
}

// The two ways to let go of a machine from the list. Asking closes the list; what follows shows as a message, like any other.
async function act(machine: MachineRow, { path, title, body, confirm, tone, done }: Action) {
  if (!(await confirmAction({ title, body, confirm, tone }))) return;
  try {
    await request<void>("POST", `/api/other-machines/${path}`, { name: machine.name });
    toast(done, "info");
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error));
  }
}

// `lifetime` is how long the web UI there keeps running unused, in words.
export function disconnectMachine(machine: MachineRow, lifetime: string) {
  if (machine.link?.state === "stopped") {
    return act(machine, { path: "disconnect", title: `Disconnect ${machine.name}?`, confirm: "Disconnect", tone: "primary", done: `${machine.name} is disconnected.`, body: `Its web UI is stopped already. A tab that still shows ${machine.name} can then no longer start it again.` });
  }
  return act(machine, {
    path: "disconnect", title: `Disconnect ${machine.name}?`, confirm: "Disconnect", tone: "primary", done: `${machine.name} is disconnected. Its web UI keeps running there.`,
    body: `The connection is closed. The web UI on ${machine.name} and its tasks keep running, until ${lifetime} have passed with no page open and no task running.`,
  });
}

export function stopMachine(machine: MachineRow) {
  return act(machine, {
    path: "stop", title: `Stop the web UI on ${machine.name}?`, confirm: "Stop it", tone: "danger", done: `The web UI on ${machine.name} is stopped.`,
    body: "Its running tasks stop with it, and what its tasks printed is gone.",
  });
}
