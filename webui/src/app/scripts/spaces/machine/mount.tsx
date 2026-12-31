import { useState, useRef, useEffect, useCallback } from "react";
import { toolArrival } from "../arrival";
import { useStale, useVisibleInterval } from "../../hooks";
import type { PageProps } from "../../Panel";
import { type MountPlan, type MountRun, type MountNote, findDevice, titleOf } from "./mount/model";
import type * as Wire from "../../../../api/contracts";
import { HttpError, request } from "../../../../scripts/state";
import "../../../styles/machine_mount.css";
import { agentButton } from "../../agent_ask";
import { backLink, refreshButton } from "../../space_kit";
import { callout, notice } from "../../widgets";
import { failureNotice } from "./failure";
import { readPicture } from "./mount/api";
import { mountBanner } from "./mount/banner";
import { DeviceList } from "./mount/device_list";
import { PlanCard } from "./mount/plan_card";
import { runMount } from "./mount/run";
import { MOUNT_HASH, MOUNT_PATH, blockText } from "./mount/words";

const MACHINE_HASH = "#/machine";
const WATCH_MILLISECONDS = 4000;
// Up to this width the card sits under the list (machine_mount.css), so choosing a device has to bring it into view.
const STACKED_LAYOUT = "(max-width: 1100px)";

const arrival = toolArrival(MOUNT_HASH);
export const open = arrival.open;

export function Page({ context: { activity } }: PageProps) {
  const incoming = arrival.useArrival();
  const origin = incoming?.origin || MACHINE_HASH;
  const [picture, setPicture] = useState<Wire.MountPicture | null>(null);
  const [problem, setProblem] = useState<Error>();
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
  // A disk that is plugged in, or mounted by something else, changes what the system has mounted. The list is read again when that does.
  const mark = useRef<string | null>(null);
  const watching = useRef(false);
  useVisibleInterval(
    async () => {
      if (busy || loading || watching.current) return;
      watching.current = true;
      const answer = await request<Pick<Wire.StoragePicture, "mark">>("GET", "/api/machine/devices/mark").catch(() => null);
      watching.current = false;
      if (!answer || !active.current) return;
      const changed = mark.current !== null && mark.current !== answer.mark;
      mark.current = answer.mark;
      if (changed) void read();
    },
    picture ? WATCH_MILLISECONDS : null,
  );
  const unsupported = problem instanceof HttpError && problem.status === 501;
  const device = picture?.devices.find(device => device.path === picked) ?? null;
  // The choices only have a place on the page while there is something to choose them for.
  const mountable = picture?.devices.some(device => device.state === "ready") ?? false;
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
          {agentButton(activity, { commands: [MOUNT_PATH] })}
          {refreshButton(read)}
        </div>
      </header>
      {run && mountBanner(run, { onReveal: () => activity.reveal(run.id), onDismiss: () => setRun(null) })}
      {problem ? (
        unsupported ? (
          notice({ glyph: "plug", title: "Mounting is not available on this system", body: problem.message })
        ) : (
          failureNotice({ title: "The device list could not be read", plain: "The system did not answer when asked for its devices.", error: problem, retry: read })
        )
      ) : (
        <div className={mountable ? "mount-columns" : "mount-columns alone"}>
          {note && !device && <div className="mount-note">{callout({ tone: "warn", title: note.title, text: note.body })}</div>}
          <DeviceList
            key={revision}
            picture={picture}
            picked={picked}
            onPick={device => {
              setPicked(device.path);
              setNote(null);
              if (matchMedia(STACKED_LAYOUT).matches)
                requestAnimationFrame(() => card.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
            }}
          />
          {mountable && (
            <aside ref={card} className="mount-card mount-plan">
              <PlanCard key={revision} picture={picture} device={device} preset={incoming?.preset ?? null} busy={busy} onMount={mount} />
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
