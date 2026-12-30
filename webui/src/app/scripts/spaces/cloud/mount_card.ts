import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { button, copyText, iconButton, pathChip, pill } from "../../widgets";
import { relativeTime } from "../../words";
import { SESSION_NAME, keptWords, kindOf, kindTile, openWords, sessionTitle, shown } from "./mount_words";
import type { MountChoices, PendingMount, MountFailure, createRunner } from "./mount_run";

type Runner = ReturnType<typeof createRunner>;
export type MountActions = Pick<Runner, "unmount" | "open"> & {
  local: boolean;
  host: string;
  session: Runner["showSession"];
  reveal: (taskId: string) => void;
  mount: (remote: Wire.CloudRemote) => void;
  retry: (remote: Wire.CloudRemote, choices: MountChoices) => void;
  setup: (remote: Wire.CloudRemote, choices: MountChoices | null) => void;
  dismiss: (remote: Wire.CloudRemote) => void;
};
type Card = { remote: Wire.CloudRemote; found: Wire.MountState; on: MountActions };

// A button that shows it is working while `action` runs, and cannot be pressed twice in that time.
export function busyButton(properties: Parameters<typeof button>[0], action: () => unknown) {
  const element = button({
    ...properties,
    onclick: async () => {
      if (element.disabled) return;
      element.disabled = true;
      element.classList.add("cloud-mount-busy");
      try {
        await action();
      } finally {
        element.disabled = false;
        element.classList.remove("cloud-mount-busy");
      }
    },
  });
  return element;
}

function copyButton(path: string) {
  const element = button({
    label: "Copy path", glyph: "copy", small: true, title: path,
    onclick: async () => {
      if (!(await copyText(path))) return;
      element.replaceChildren(icon("check", 14), h("span", { text: "Copied" }));
      setTimeout(() => element.replaceChildren(icon("copy", 14), h("span", { text: "Copy path" })), 1400);
    },
  });
  return element;
}

// One place the account is mounted at: where, what keeps it there, and what can be done with it. A process whose folder has not appeared
// is shown as starting, with the way to stop it.
function liveBlock({ remote, mount, found, on }: Card & { mount: Wire.LiveMount }) {
  if (!mount.mounted) {
    return h(
      "div",
      { class: "cloud-mount-live starting" },
      h("div", { class: "cloud-mount-place" }, h("i", { class: "ring" }), h("span", { class: "cloud-mount-path", title: mount.place, text: shown(mount.place) })),
      h("p", { text: `rclone is running, but the folder has not appeared yet. ${keptWords(mount)}.` }),
      h("div", { class: "cloud-mount-actions" }, h("span", { class: "spacer" }), busyButton({ label: "Stop it", glyph: "stop", small: true }, () => on.unmount(remote, mount))),
    );
  }
  const inSession = (mount.by === "tmux" || mount.by === "tuios") && mount.inside === "";
  return h(
    "div",
    { class: "cloud-mount-live" },
    h("div", { class: "cloud-mount-place" }, icon("folder", 17), h("span", { class: "cloud-mount-path", title: mount.place, text: shown(mount.place) })),
    h(
      "p",
      {},
      [keptWords(mount), mount.since && `mounted ${relativeTime(mount.since)}`].filter(Boolean).join(" · "),
      // The command finds the session it made and opens it in the Activity panel; with the folder mounted it starts nothing new.
      inSession && " · ",
      inSession && h("button", { class: "link", type: "button", text: "Show the session", title: `Opens the ${mount.by} session ${SESSION_NAME} in the Activity panel`, onclick: () => on.session(remote, mount) }),
    ),
    (mount.read_only || mount.inside) && h("div", { class: "cloud-mount-tags" }, mount.read_only && pill("Read-only", "accent"), mount.inside && pill(`Only its folder ${mount.inside}`)),
    h(
      "div",
      { class: "cloud-mount-actions" },
      found.needs.can_open && on.local && busyButton({ label: openWords(found.system), glyph: "external", small: true, title: `Shows the folder on ${on.host}` }, () => on.open(mount)),
      copyButton(mount.place),
      h("span", { class: "spacer" }),
      busyButton({ label: "Unmount", glyph: "eject", small: true, title: "Takes the folder away. Nothing in the cloud is deleted." }, () => on.unmount(remote, mount)),
    ),
  );
}

function waitingBlock(pending: PendingMount, on: MountActions) {
  const session = pending.how !== "background";
  return h(
    "div",
    { class: "cloud-mount-waiting" },
    h("i", { class: "ring" }),
    h("div", {}, h("strong", { text: session ? `Starting ${sessionTitle(pending.how).replace("In ", "in ")}` : "Mounting" }), h("span", { text: session ? "Its terminal is in the Activity panel. This card changes when the folder appears." : "Waiting for the folder to appear. This can take up to half a minute." })),
    pending.taskId && button({ label: "Show the terminal", glyph: "terminal", small: true, onclick: () => on.reveal(pending.taskId!) }),
  );
}

// Why the last try did not work: the page's sentence, rclone's own last words, what to try, and the file with the rest.
function failureBlock(remote: Wire.CloudRemote, failure: MountFailure, on: MountActions) {
  return h(
    "div",
    { class: "cloud-mount-failure", role: "alert" },
    h("div", { class: "cloud-mount-failure-head" }, icon("alert", 17), h("strong", { text: failure.message }), iconButton("close", "Dismiss", () => on.dismiss(remote))),
    failure.detail && h("pre", { text: failure.detail }),
    failure.hint && h("p", { text: failure.hint }),
    failure.log && h("p", { class: "cloud-mount-failure-log" }, "What rclone wrote: ", pathChip(failure.log)),
    h(
      "div",
      { class: "cloud-mount-actions" },
      failure.taskId && button({ label: "Show the terminal", glyph: "terminal", small: true, onclick: () => on.reveal(failure.taskId!) }),
      h("span", { class: "spacer" }),
      button({ label: "Change the choices", glyph: "sliders", small: true, onclick: () => on.setup(remote, failure.choices) }),
      failure.choices && button({ label: "Try again", glyph: "refresh", small: true, tone: "primary", onclick: () => on.retry(remote, failure.choices) }),
    ),
  );
}

// A cloud account as a card: what it is, whether it is mounted right now, where and by what, and the one thing to do next. `pending` is a
// mount this page started and is waiting for, `failure` how its last try ended, `block` why nothing can be mounted on this machine yet.
export function remoteCard({ remote, found, pending, failure, block, on }: Card & { pending?: PendingMount; failure?: MountFailure; block: string }) {
  const up = remote.mounts.filter((mount) => mount.mounted);
  const tone = up.length > 0 ? "mounted" : pending || remote.mounts.length > 0 ? "working" : failure ? "failed" : "idle";
  const badge = { mounted: pill("Mounted", "good"), working: pill("Starting", "accent"), failed: pill("Did not mount", "bad"), idle: pill("Not mounted") }[tone];
  const idle = remote.mounts.length === 0 && !pending;
  // What is missing on this machine is said once, above the cards. Here it only keeps the button from being pressed, and says why on hover.
  const start = idle && !failure && busyButton({ label: "Mount", glyph: "plug", title: block ? `${block}. The top of the page shows how to get it.` : `Mounts it at ${shown(remote.usual_place)}, in the background` }, () => on.mount(remote));
  if (start) start.disabled = Boolean(block);
  return h(
    "article",
    { class: `cloud-mount-card ${tone}`, "data-name": remote.name },
    h("header", {}, kindTile(remote, 46), h("div", { class: "cloud-mount-card-title" }, h("h3", { title: remote.name, text: remote.name }), h("span", { title: remote.over || undefined, text: kindOf(remote).label })), badge),
    // A mount this page is waiting for shows as one thing: its own rclone, seen by a reading in between, is not listed beside the wait.
    remote.mounts.filter((mount) => mount.mounted || !pending).map((mount) => liveBlock({ remote, mount, found, on })),
    pending && waitingBlock(pending, on),
    failure && !pending && failureBlock(remote, failure, on),
    start && h("div", { class: "cloud-mount-place idle" }, h("span", { text: "Appears at" }), pathChip(remote.usual_place)),
    start && h("div", { class: "cloud-mount-actions" }, start, button({ label: "Choose where and how", glyph: "sliders", tone: "ghost", onclick: () => on.setup(remote, null) })),
  );
}
