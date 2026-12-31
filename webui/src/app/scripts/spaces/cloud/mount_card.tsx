import { useState } from "react";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { button, copyChip, iconButton, pathChip, pill } from "../../widgets";
import { relativeTime } from "../../words";
import { SESSION_NAME, keptWords, kindOf, kindTile, openWords, sessionTitle, shown } from "./mount_words";
import type { MountChoices, PendingMount, MountFailure, useRunner } from "./mount_run";
import { details } from "./family";

type Runner = ReturnType<typeof useRunner>;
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

function BusyButton({ action, ...props }: Parameters<typeof button>[0] & { action: () => unknown }) {
  const [busy, setBusy] = useState(false);
  return button({
    ...props,
    disabled: busy || props.disabled,
    className: busy ? "cloud-mount-busy" : "",
    onclick: async () => {
      setBusy(true);
      try {
        await action();
      } finally {
        setBusy(false);
      }
    },
  });
}

// One place the account is mounted at: where, what keeps it there, and what can be done with it. A process whose folder has not appeared
// is shown as starting, with the way to stop it.
function LiveBlock({ remote, mount, found, on }: Card & { mount: Wire.LiveMount }) {
  if (!mount.mounted) {
    return (
      <div className="cloud-mount-live starting">
        <div className="cloud-mount-place">
          <i className="ring" />
          <span className="cloud-mount-path" title={mount.place}>
            {shown(mount.place)}
          </span>
        </div>
        <p>{`rclone is running, but the folder has not appeared yet. ${keptWords(mount)}.`}</p>
        <div className="cloud-mount-actions">
          <span className="spacer" />
          {<BusyButton {...{ label: "Stop it", glyph: "stop", small: true }} action={() => on.unmount(remote, mount)} />}
        </div>
      </div>
    );
  }
  const inSession = (mount.by === "tmux" || mount.by === "tuios") && mount.inside === "";
  return (
    <div className="cloud-mount-live">
      <div className="cloud-mount-place">
        {icon("folder", 17)}
        <span className="cloud-mount-path" title={mount.place}>
          {shown(mount.place)}
        </span>
      </div>
      <p>
        {[keptWords(mount), mount.since && `mounted ${relativeTime(mount.since)}`].filter(Boolean).join(" · ")}
        {inSession && " · "}
        {inSession && (
          <button
            className="link"
            type="button"
            title={`Opens the ${mount.by} session ${SESSION_NAME} in the Activity panel`}
            onClick={() => on.session(remote, mount)}
          >
            Show the session
          </button>
        )}
      </p>
      {(mount.read_only || mount.inside) && (
        <div className="cloud-mount-tags">
          {mount.read_only && pill("Read-only", "accent")}
          {mount.inside && pill(`Only its folder ${mount.inside}`)}
        </div>
      )}
      <div className="cloud-mount-actions">
        {found.needs.can_open && on.local && (
          <BusyButton
            {...{ label: openWords(found.system), glyph: "external", small: true, title: `Shows the folder on ${on.host}` }}
            action={() => on.open(mount)}
          />
        )}
        {copyChip(mount.place, "Copy path")}
        <span className="spacer" />
        {
          <BusyButton
            {...{ label: "Unmount", glyph: "eject", small: true, title: "Takes the folder away. Nothing in the cloud is deleted." }}
            action={() => on.unmount(remote, mount)}
          />
        }
      </div>
    </div>
  );
}

function waitingBlock(pending: PendingMount, on: MountActions) {
  const session = pending.how !== "background";
  return (
    <div className="cloud-mount-waiting">
      <i className="ring" />
      <div>
        <strong>{session ? `Starting ${sessionTitle(pending.how).replace("In ", "in ")}` : "Mounting"}</strong>
        <span>
          {session
            ? "Its terminal is in the Activity panel. This card changes when the folder appears."
            : "Waiting for the folder to appear. This can take up to half a minute."}
        </span>
      </div>
      {pending.taskId && button({ label: "Show the terminal", glyph: "terminal", small: true, onclick: () => on.reveal(pending.taskId!) })}
    </div>
  );
}

// Why the last try did not work: the page's sentence, rclone's own last words, what to try, and the file with the rest.
function failureBlock(remote: Wire.CloudRemote, failure: MountFailure, on: MountActions) {
  return (
    <div className="cloud-mount-failure" role="alert">
      <div className="cloud-mount-failure-head">
        {icon("alert", 17)}
        <strong>{failure.message}</strong>
        {iconButton("close", "Dismiss", () => on.dismiss(remote))}
      </div>
      {failure.hint && <p>{failure.hint}</p>}
      {details(failure.detail)}
      {failure.log && <p className="cloud-mount-failure-log">Everything rclone wrote: {pathChip(failure.log)}</p>}
      <div className="cloud-mount-actions">
        {failure.taskId && button({ label: "Show the terminal", glyph: "terminal", small: true, onclick: () => on.reveal(failure.taskId!) })}
        <span className="spacer" />
        {button({ label: "Change the choices", glyph: "sliders", small: true, onclick: () => on.setup(remote, failure.choices) })}
        {failure.choices &&
          button({ label: "Try again", glyph: "refresh", small: true, tone: "primary", onclick: () => on.retry(remote, failure.choices) })}
      </div>
    </div>
  );
}

// A cloud account as a card: what it is, whether it is mounted right now, where and by what, and the one thing to do next. `pending` is a
// mount this page started and is waiting for, `failure` how its last try ended, `block` why nothing can be mounted on this machine yet.
export function RemoteCard({ remote, found, pending, failure, block, on }: Card & { pending?: PendingMount; failure?: MountFailure; block: string }) {
  const up = remote.mounts.filter(mount => mount.mounted);
  const tone = up.length > 0 ? "mounted" : pending || remote.mounts.length > 0 ? "working" : failure ? "failed" : "idle";
  const badge = {
    mounted: pill("Mounted", "good"),
    working: pill("Starting", "accent"),
    failed: pill("Did not mount", "bad"),
    idle: pill("Not mounted"),
  }[tone];
  const idle = remote.mounts.length === 0 && !pending;
  // What is missing on this machine is said once, above the cards. Here it only keeps the button from being pressed, and says why on hover.

  const start = idle && !failure && (
    <BusyButton
      label="Mount"
      glyph="plug"
      disabled={Boolean(block)}
      title={block ? `${block}. The top of the page shows how to get it.` : `Mounts it at ${shown(remote.usual_place)}, in the background`}
      action={() => on.mount(remote)}
    />
  );
  return (
    <article className={`cloud-mount-card ${tone}`} data-name={remote.name}>
      <header>
        {kindTile(remote, 46)}
        <div className="cloud-mount-card-title">
          <h3 title={remote.name}>{remote.name}</h3>
          <span title={remote.over || undefined}>{kindOf(remote).label}</span>
        </div>
        {badge}
      </header>
      {remote.mounts
        .filter(mount => mount.mounted || !pending)
        .map(mount => (
          <LiveBlock key={mount.place} remote={remote} mount={mount} found={found} on={on} />
        ))}
      {pending && waitingBlock(pending, on)}
      {failure && !pending && failureBlock(remote, failure, on)}
      {start && (
        <div className="cloud-mount-place idle">
          <span>Appears at</span>
          {pathChip(remote.usual_place)}
        </div>
      )}
      {start && (
        <div className="cloud-mount-actions">
          {start}
          {button({ label: "Choose where and how", glyph: "sliders", tone: "ghost", onclick: () => on.setup(remote, null) })}
        </div>
      )}
    </article>
  );
}
