import { useState, useRef, useEffect, useCallback } from "react";
import { toolArrival } from "../arrival";
import { useStale } from "../../hooks";
import { Button } from "../../controls";
import type { PageProps } from "../../Panel";
import { type MountPlan, type MountRun, type MountNote, findDevice, titleOf } from "./mount/model";
import type * as Wire from "../../../../api/contracts";
import { HttpError } from "../../../../scripts/state";
import "../../../styles/machine_mount.css";
import { formatClock } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { backLink } from "../../space_kit";
import { button, notice } from "../../widgets";
import { readPicture } from "./mount/api";
import { mountBanner } from "./mount/banner";
import { DeviceList } from "./mount/device_list";
import { PlanCard } from "./mount/plan_card";
import { runMount } from "./mount/run";
import { MOUNT_HASH, MOUNT_PATH, blockText } from "./mount/words";

const MACHINE_HASH = "#/machine";
// Up to this width the card sits under the list (machine_mount.css), so choosing a device has to bring it into view.
const STACKED_LAYOUT = "(max-width: 1100px)";

const arrival = toolArrival(MOUNT_HASH);
export const open = arrival.open;

export function Page({ context: { activity, tools } }: PageProps) {
  const incoming = arrival.useArrival();
  const origin = incoming?.origin || MACHINE_HASH;
  const [picture, setPicture] = useState<Wire.MountPicture | null>(null);
  const [problem, setProblem] = useState<Error>();
  const [readAt, setReadAt] = useState(0);
  const [picked, setPicked] = useState("");
  const [note, setNote] = useState<MountNote | null>(null);
  const [run, setRun] = useState<MountRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [launching, setLaunching] = useState(false);
  const [revision, setRevision] = useState(0);
  const card = useRef<HTMLElement>(null);
  const fresh = useRef(true);
  const active = useRef(false);
  const current = useRef<AbortController | null>(null);
  const read = useCallback(async () => {
    if (!active.current) return null;
    current.current?.abort();
    const { signal } = (current.current = new AbortController());
    setLoading(true);
    try {
      const next = await readPicture(signal);
      if (signal.aborted) return null;
      setProblem(undefined);
      setPicture(next);
      setReadAt(Date.now() / 1000);
      if (fresh.current) {
        fresh.current = false;
        const query = incoming?.preset.device_query?.trim();
        const wanted = query ? findDevice(next.devices, query) : undefined;
        const waiting = next.devices.filter(device => device.state === "ready");
        const selected = wanted ?? (!query && waiting.length === 1 ? waiting[0] : undefined);
        setPicked(selected?.state === "ready" ? selected.path : "");
        let note: MountNote | null = null;
        if (query && !wanted)
          note = {
            title: `"${query}" is not in the list`,
            body: "No device attached to this machine goes by that name, or more than one does. Choose one from the list.",
          };
        else if (wanted?.state === "mounted") note = { title: `${titleOf(wanted)} is already mounted`, body: `It is at ${wanted.mounted_at}.` };
        else if (wanted?.state === "blocked") note = { title: `${titleOf(wanted)} cannot be mounted here`, body: blockText(wanted, next.system) };
        setNote(note);
        setRevision(value => value + 1);
      } else setPicked(path => (next.devices.some(device => device.path === path && device.state === "ready") ? path : ""));
      return next;
    } catch (error) {
      if (!signal.aborted) setProblem(error instanceof Error ? error : new Error(String(error)));
      return null;
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [incoming]);
  useEffect(() => {
    active.current = true;
    fresh.current = true;
    void read();
    return () => {
      active.current = false;
      current.current?.abort();
    };
  }, [read]);
  useStale(() => {
    if (run?.phase !== "mounting") void read();
  });
  const busy = launching || run?.phase === "mounting";
  const unsupported = problem instanceof HttpError && problem.status === 501;
  const device = picture?.devices.find(device => device.path === picked) ?? null;
  async function mount(device: Wire.MountDevice, plan: MountPlan) {
    if (busy) return;
    setLaunching(true);
    await runMount({
      activity,
      device,
      plan,
      read,
      onPhase(next) {
        setLaunching(false);
        setRun(previous => (next.phase === "mounting" || previous?.id === next.id ? next : previous));
      },
    });
    setLaunching(false);
  }
  useEffect(() => {
    if (run?.phase === "done") card.current?.closest(".stage")?.scrollTo({ top: 0, behavior: "smooth" });
  }, [run]);
  return (
    <div className="mount">
      <header className="view-head">
        <div className="view-title">
          {backLink(origin, origin === MACHINE_HASH ? "Machine" : "Back")}
          <h1>Mount a device</h1>
          <p>Pick a disk or one of its parts, say where it should appear, and mount it.</p>
        </div>
        <div className="view-actions">
          <span className="mount-stamp">{picture && "Read at " + formatClock(readAt)}</span>
          {agentButton(activity, { commands: [MOUNT_PATH] })}
          <Button glyph="sliders" title="The command's own form, with everything it can do" onClick={() => tools.open(MOUNT_PATH, { plain: true })}>
            Every option
          </Button>
          <Button glyph="refresh" disabled={loading} onClick={read}>
            Refresh
          </Button>
        </div>
      </header>
      {run && mountBanner(run, { onReveal: () => activity.reveal(run.id), onDismiss: () => setRun(null) })}
      {problem ? (
        notice({
          glyph: unsupported ? "plug" : "alert",
          tone: unsupported ? "" : "bad",
          title: unsupported ? "Mounting is not available on this system" : "The device list could not be read",
          body: problem.message,
          action: !unsupported && button({ label: "Try again", glyph: "refresh", small: true, onclick: read }),
        })
      ) : (
        <div className="mount-columns">
          <DeviceList
            key={revision}
            picture={picture}
            picked={picked}
            onRefresh={read}
            onPick={device => {
              setPicked(device.path);
              setNote(null);
              if (matchMedia(STACKED_LAYOUT).matches)
                requestAnimationFrame(() => card.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
            }}
          />
          <aside ref={card} className="mount-card mount-plan">
            <PlanCard
              key={revision}
              picture={picture}
              device={device}
              preset={incoming?.preset ?? null}
              note={note}
              busy={busy}
              tools={tools}
              onMount={mount}
            />
          </aside>
        </div>
      )}
    </div>
  );
}
