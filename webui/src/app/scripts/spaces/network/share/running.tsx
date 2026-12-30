import { useEffect, useRef, useState } from "react";
import type * as Wire from "../../../../../api/contracts";
import { icon, tildify, toast } from "../../../../../scripts/dom";
import { request, state } from "../../../../../scripts/state";
import { confirmAction } from "../../../overlays";
import { button, copyChip, pill } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { cardHead } from "../kit";
import { SHARE_API, qrButton, type Watched } from "./kit";

const OUTCOMES = {
  stopped: "It was stopped.",
  already_gone: "It had already ended.",
  still_running: "It did not stop in time. Stop it from the Processes page.",
  not_allowed: "It belongs to another account, so StackOps may not stop it.",
  failed: "It could not be stopped.",
};
const OWN_SETTLE_MILLISECONDS = 700;
const LOOPBACK = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])[:/]/;
const codeKinds = ["workspace", "tunnel"];
const WORDS = { folder: "Serving", terminal: "Running", workspace: "Editing", tunnel: "Tunnel", send: "Sending", receive: "Receiving into" };

export function useRunning(latest: Wire.RunningShare[], onStopped: () => void) {
  const [fresh, setFresh] = useState<number>();
  const [stopping, setStopping] = useState<number>();
  const started = useRef(new Map<number, Watched | null>()).current;
  const active = useRef(latest);
  useEffect(() => {
    active.current = latest;
    for (const pid of started.keys()) if (!latest.some(share => share.pid === pid)) started.delete(pid);
  }, [latest, started]);

  async function stop(share: Wire.RunningShare) {
    // One this page started stops at one click. Any other may be somebody's work in a terminal, so that is asked first.
    if (
      share.keeper === null &&
      !started.has(share.pid) &&
      !(await confirmAction({
        title: `Stop ${share.tool}?`,
        body: `It runs by itself in the background${share.subject ? ` and shares ${share.subject}` : ""}. Whoever is using it is cut off.`,
        confirm: "Stop it",
        tone: "danger",
      }))
    )
      return;
    setStopping(share.pid);
    // A share that runs as a task of this page is stopped as that task, so the Activity panel shows it as stopped and not as failed.
    const own = started.get(share.pid);
    if (own) {
      await own.stop();
      toast(OUTCOMES.stopped, "info");
      await new Promise(resolve => setTimeout(resolve, OWN_SETTLE_MILLISECONDS));
      setStopping(undefined);
      return onStopped();
    }
    try {
      const { outcome } = await request<Wire.NetworkShareOverviewStopAnswer>("POST", `${SHARE_API}/stop`, { pid: share.pid, started: share.started });
      toast(OUTCOMES[outcome], ["stopped", "already_gone"].includes(outcome) ? "info" : "error");
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    }
    setStopping(undefined);
    onStopped();
  }

  return {
    fresh,
    stop,
    stopping,
    mark(pid: number, run: Watched | null) {
      started.set(pid, run);
      setFresh(pid);
    },
    stopByPid(pid: number) {
      const share = active.current.find(item => item.pid === pid);
      if (share) return stop(share);
      return onStopped();
    },
  };
}

export function RunningList({
  title,
  empty,
  shown,
  running: { fresh, stop, stopping },
}: {
  title: string;
  empty: string;
  shown: Wire.RunningShare[];
  running: ReturnType<typeof useRunning>;
}) {
  const address = (label: string, url: string | false) =>
    url && (
      <span className="share-address">
        <em>{label}</em>
        {copyChip(url)}
        <a className="link" href={url} target="_blank" rel="noopener noreferrer" title="Open it">
          {icon("external", 13)}
        </a>
        {qrButton(url)}
      </span>
    );
  const row = (share: Wire.RunningShare) => (
    <li key={share.pid} className={`share-row${fresh && share.pid === fresh ? " fresh" : ""}`}>
      <span className="share-row-glyph">
        {icon(
          share.kind === "folder"
            ? "folder"
            : share.kind === "terminal"
              ? "terminal"
              : share.kind === "send" || share.kind === "receive"
                ? "sync"
                : "code",
          18,
        )}
      </span>
      <div className="share-row-text">
        <strong>
          <span>{WORDS[share.kind]}</span>
          {share.subject && <code title={share.subject}>{tildify(share.subject, state.boot.home)}</code>}
        </strong>
        <div className="share-addresses">
          {address("Network", !LOOPBACK.test(share.url) && share.url)}
          {address("This machine", share.local_url)}
          {address("Internet", share.public_url)}
        </div>
        <div className="share-row-meta">
          {pill(share.tool, "accent")}
          {share.protected === true &&
            pill(codeKinds.includes(share.kind) ? "Needs its token or sign-in" : share.user ? `Password, as ${share.user}` : "Password", "good")}
          {share.protected === false && pill(codeKinds.includes(share.kind) ? "No token" : "No password", "warn")}
          {share.port !== null && <span>{`port ${share.port}`}</span>}
          <span>{`started ${relativeTime(share.started)}`}</span>
          {share.keeper === null && <span>runs in the background</span>}
        </div>
      </div>
      {button({ label: "Stop", glyph: "stop", small: true, disabled: stopping === share.pid, onclick: () => stop(share) })}
    </li>
  );

  return (
    <section className="network-card share-running-card">
      {cardHead(title, <span className="count">{shown.length ? plural(shown.length, "share") : ""}</span>)}
      <ul className="share-running">
        {shown.length ? (
          shown.map(row)
        ) : (
          <li className="share-none">
            {icon("info", 15)}
            <span>{empty}</span>
          </li>
        )}
      </ul>
    </section>
  );
}
