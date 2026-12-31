import { useEffect, useRef, useState } from "react";
import type { Activity } from "../../activity";
import type * as Wire from "../../../../api/contracts";
import { toast } from "../../../../scripts/dom";
import { confirmAction } from "../../overlays";
import { endMount, openMount, startMount } from "./mount_api";
import { PATH, SESSION_NAME, listed, shown } from "./mount_words";
type MountTarget = Pick<Wire.PlaceTarget, "name" | "place">;
export type MountChoices = {
  targets: MountTarget[];
  keeper: string;
  readOnly: boolean;
  timeout: number | null;
  usual: boolean;
  folder: string;
};
export type PendingMount = { how: string; taskId?: string };
export type MountFailure = { message: string; detail: string; hint: string; log: string; taskId?: string; choices: MountChoices };

const SESSION_POLL_MILLISECONDS = 2000;
// How long a mount kept in a terminal session may take to show up, and how long after its terminal ended it is still waited for.
const SESSION_LIMIT_MILLISECONDS = 90000;
const SETTLE_MILLISECONDS = 6000;
const HOLDERS_NAMED = 4;
const TOKENS = PATH.split(" ");
const wait = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds));
const isUp = (found: Wire.MountState | null, name: string) =>
  Boolean(found?.remotes.find(remote => remote.name === name)?.mounts.some(mount => mount.mounted));

export function useRunner(activity: Activity, read: () => Promise<Wire.MountState | null>) {
  const [progress, setProgress] = useState(new Map<string, PendingMount | MountFailure>());
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  function update(name: string, status?: PendingMount | MountFailure) {
    setProgress(previous => {
      const next = new Map(previous);
      if (status) next.set(name, status);
      else next.delete(name);
      return next;
    });
  }
  function failed(target: MountTarget, error: { message: string; payload?: Wire.JsonObject | null }, choices: MountChoices, taskId?: string) {
    update(target.name, {
      message: error.message,
      detail: String(error.payload?.detail ?? ""),
      hint: String(error.payload?.hint ?? ""),
      log: String(error.payload?.log ?? ""),
      taskId,
      choices: { ...choices, targets: [target], usual: false, folder: target.place },
    });
  }

  // A background mount is started by the server, which answers once the folder is there or says why it is not.
  async function background(target: MountTarget, choices: MountChoices) {
    update(target.name, { how: "background" });
    let started = null;
    try {
      started = await startMount({ remote: target.name, place: target.place, readOnly: choices.readOnly, timeout: choices.timeout });
      update(target.name);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      failed(target, error, choices);
    }
    if (active.current) await read();
    if (started) toast(started.already ? `${target.name} was already mounted.` : `${target.name} is mounted.`, "info");
  }

  // A mount kept in a terminal session is the command itself, as a task in the Activity panel: it builds the session and opens it there.
  // The command does not end when the folder appears, so the state is read every two seconds until it shows the mount.
  async function session(choices: MountChoices) {
    const { targets } = choices;
    for (const target of targets) update(target.name, { how: choices.keeper });
    let task;
    try {
      task = await activity.start({
        title: `Mount ${listed(targets.map(target => target.name))}`,
        emoji: "🔗",
        interactive: true,
        reveal: true,
        arguments: [
          ...TOKENS,
          ...targets.map(target => target.name),
          ...(choices.usual ? [] : ["--destination", choices.folder]),
          ...(choices.keeper === "mprocs" ? [] : ["--backend", choices.keeper]),
        ],
      });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      for (const target of targets) failed(target, error, choices);
      return;
    }
    const pending = new Set(targets);
    for (const target of targets) update(target.name, { how: choices.keeper, taskId: task.id });
    let ended = 0;
    task.done.then(() => (ended = Date.now()));
    const began = Date.now();
    while (pending.size && active.current) {
      await wait(SESSION_POLL_MILLISECONDS);
      if (!active.current) return;
      const found = await read();
      const over = (ended > 0 && Date.now() - ended > SETTLE_MILLISECONDS) || Date.now() - began > SESSION_LIMIT_MILLISECONDS;
      for (const target of pending) {
        if (isUp(found, target.name)) {
          update(target.name);
          toast(`${target.name} is mounted.`, "info");
        } else if (over)
          failed(
            target,
            {
              message: `${target.name} is not mounted.`,
              payload: {
                hint:
                  ended > 0
                    ? "Its terminal ended before the folder appeared. The Activity panel shows what it said."
                    : "Its terminal is still open in the Activity panel. Look there for what it is waiting for.",
              },
            },
            choices,
            task.id,
          );
        else continue;
        pending.delete(target);
      }
    }
  }

  const mount = (choices: MountChoices) =>
    choices.keeper === "background" ? Promise.all(choices.targets.map(target => background(target, choices))) : session(choices);

  // Ended at once when nothing uses the folder. When programs do, the person is told which and asked first: rclone unmounts under them.
  async function unmount(remote: Wire.CloudRemote, mounted: Wire.LiveMount) {
    try {
      const { ended, holders } = await endMount(mounted.place, false);
      if (!ended) {
        const programs = [...new Set(holders.map(holder => holder.name))];
        const named =
          programs.length > HOLDERS_NAMED
            ? `${programs.slice(0, HOLDERS_NAMED).join(", ")} and ${programs.length - HOLDERS_NAMED} more`
            : listed(programs);
        const sure = await confirmAction({
          title: `Unmount “${remote.name}” while it is in use?`,
          confirm: "Unmount anyway",
          tone: "danger",
          body: `${named} ${programs.length === 1 ? "has" : "have"} a file or a folder open in ${shown(mounted.place)}. Unmounting cuts ${programs.length === 1 ? "it" : "them"} off, and work that is not saved yet can be lost.${mounted.read_only ? "" : " A file saved in the last few seconds may not have reached the cloud; it is sent the next time this account is mounted."}`,
        });
        if (!sure) return undefined;
        await endMount(mounted.place, true);
      }
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
      return read();
    }
    // Ending the mount leaves the rest of its terminal session as it was: the file browser, the monitor and the shell.
    const session = mounted.by === "tmux" || mounted.by === "tuios" ? ` Its ${mounted.by} session ${SESSION_NAME} is still open.` : "";
    toast(mounted.mounted ? `${remote.name} is unmounted.${session}` : `The mount of ${remote.name} was stopped.`, "info");
    return read();
  }

  return {
    progress,
    mount,
    unmount,
    open: (mounted: Wire.LiveMount) => openMount(mounted.place).catch(error => toast(error.message)),
    // The command finds the session it made and opens it; with the folder mounted it starts nothing new.
    showSession: (remote: Wire.CloudRemote, mounted: Wire.LiveMount) =>
      activity
        .start({
          title: `${remote.name} · ${mounted.by} session`,
          emoji: "🔗",
          interactive: true,
          reveal: true,
          arguments: [...TOKENS, remote.name, "--destination", mounted.place, "--backend", mounted.by],
        })
        .catch(error => toast(error.message)),
    dismiss: (name: string) => update(name),
  };
}
