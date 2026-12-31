import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Icon, formatClock } from "../../scripts/dom";
import { state } from "../../scripts/state";
import { Tile } from "./cards";
import { Button } from "./controls";
import type { CleanupRun } from "./disk_cleanup_run";
import type { Progress, Scanner } from "./disk_cleanup_scan";
import { clockText, sizeText } from "./disk_cleanup_words";
import { countUp, replay } from "./motion";
import { plural } from "./words";

const NEARLY_FULL = 0.1;
const NAMED_LIMIT = 2;

function ScanProgress({ scan }: { scan: Progress }) {
  const [elapsed, setElapsed] = useState(scan.seconds);
  useEffect(() => {
    const start = performance.now();
    setElapsed(scan.seconds);
    const timer = window.setInterval(() => setElapsed(scan.seconds + (performance.now() - start) / 1000), 1000);
    return () => clearInterval(timer);
  }, [scan.seconds]);
  const names = scan.measuring.map(target => target.title);
  const status = scan.loading
    ? "Starting…"
    : `Measuring ${names.slice(0, NAMED_LIMIT).join(", ")}${names.length > NAMED_LIMIT ? ` and ${names.length - NAMED_LIMIT} more` : ""} · ${scan.total - scan.done} of ${scan.total} left · ${clockText(elapsed)}`;
  return (
    <div className="cleanup-progress">
      <div className="cleanup-bar">
        <i style={{ transform: `scaleX(${scan.total ? scan.done / scan.total : 0})` }} />
      </div>
      <p>
        <i className="ring" />
        <span>{status}</span>
      </p>
      <small className="dim">Big folders take a minute or two to measure. You can start ticking what is already here.</small>
    </div>
  );
}

function Disk({ drive, picked }: { drive: NonNullable<ReturnType<Scanner["disk"]>>; picked: number }) {
  const tight = drive.free / drive.total < NEARLY_FULL;
  const gained = Math.min(picked, drive.total - drive.free);
  const usedShare = Math.max(drive.total - drive.free - gained, 0) / drive.total;
  return (
    <div className={tight ? "cleanup-disk tight" : "cleanup-disk"}>
      <div className="cleanup-disk-head">
        <span className="overline">This disk</span>
        {tight && <span className="pill bad">Almost full</span>}
      </div>
      <div className="cleanup-disk-figure">
        <strong className="num">{sizeText(drive.free)} free</strong>
        <span className="dim">of {sizeText(drive.total)}</span>
      </div>
      <div className="disk-meter">
        <i className="used" style={{ "--share": usedShare } as CSSProperties} />
        <i className="gain" style={{ "--from": usedShare, "--share": gained / drive.total } as CSSProperties} />
      </div>
      <p>
        {picked > 0 ? (
          <>
            After removing them, about <b>{sizeText(drive.free + picked)} free</b>
          </>
        ) : (
          "Tick places below to see how much room you get back."
        )}
      </p>
    </div>
  );
}

export function CleanupSummary({
  scan,
  drive,
  found,
  safe,
  places,
  picked,
  onTickSafe,
}: {
  scan: Progress;
  drive: ReturnType<Scanner["disk"]>;
  found: number;
  safe: number;
  places: number;
  picked: number;
  // Ticks every safe place that is not ticked yet. Left out when there is none.
  onTickSafe?: () => void;
}) {
  const figure = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!scan.loading && figure.current) countUp(figure.current, found, value => (found === 0 ? "0 GB" : sizeText(value, found)));
  }, [found, scan.loading]);
  return (
    <section className="cleanup-hero">
      <div className="cleanup-total">
        <span className="overline">{scan.loading ? "Looking around" : scan.busy ? "Found so far" : "Can be freed"}</span>
        <strong className="cleanup-figure num" ref={figure}>
          —
        </strong>
        <p>
          {scan.loading ? (
            "Finding the places that collect clutter…"
          ) : !places ? (
            scan.busy ? (
              "Nothing yet."
            ) : (
              "Nothing to remove right now."
            )
          ) : (
            <>
              in {plural(places, "place")} ·{" "}
              {safe > 0 ? (
                <>
                  <b>{sizeText(safe)}</b> of it is safe to remove
                </>
              ) : (
                "none of it is marked safe"
              )}
            </>
          )}
        </p>
        {onTickSafe && (
          <Button small glyph="check" className="cleanup-tick-safe" title="Safe places come back by themselves the next time they are needed" onClick={onTickSafe}>
            Tick the safe ones
          </Button>
        )}
        {scan.busy && <ScanProgress scan={scan} />}
      </div>
      {drive && <Disk drive={drive} picked={picked} />}
    </section>
  );
}

// What is ticked, and the one button that removes it. It is on the page only while something is ticked.
export function CleanupTray({
  count,
  bytes,
  unsure,
  onClear,
  onClean,
}: {
  count: number;
  bytes: number;
  unsure: boolean;
  onClear: () => void;
  onClean: () => void;
}) {
  const tray = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (tray.current) replay(tray.current, "bump");
  }, [count]);
  return (
    <div className="tray cleanup-tray" ref={tray}>
      <Tile icon="trash" hue={350} size={38} />
      <div className="cleanup-tray-text">
        <strong>{`${plural(count, "place")} ticked`}</strong>
        <span>{`You will free ${bytes > 0 ? `about ${sizeText(bytes)}` : "an unknown amount"}${unsure && bytes > 0 ? " or more" : ""}`}</span>
      </div>
      <span className="spacer" />
      <Button className="ghost" onClick={onClear}>
        Clear
      </Button>
      <Button primary glyph="trash" onClick={onClean}>
        {`Remove ${plural(count, "place")}…`}
      </Button>
    </div>
  );
}

function Outcome({ item }: { item: CleanupRun["items"][number] }) {
  const text =
    item.after === 0
      ? item.before
        ? `${sizeText(item.before)} removed`
        : "Removed"
      : item.after === null
        ? "Not checked"
        : item.before && item.after < item.before
          ? `${sizeText(item.after)} left`
          : "Still there";
  return (
    <li className={item.after === 0 ? "gone" : "kept"}>
      <Icon name={item.after === 0 ? "check" : "alert"} size={13} />
      <span>{item.title}</span>
      <b className="num">{text}</b>
    </li>
  );
}

export function CleanupBanner({ run, onReveal, onDismiss }: { run: CleanupRun; onReveal: () => void; onDismiss: () => void }) {
  const dismiss = run.phase === "done" ? "Dismiss" : "Stop waiting for it";
  const close = (
    <button className="icon-btn" type="button" title={dismiss} aria-label={dismiss} onClick={onDismiss}>
      <Icon name="close" />
    </button>
  );
  if (run.phase !== "done") {
    const cleaning = run.phase === "cleaning";
    return (
      <section className="cleanup-banner working">
        <span className="task-mark">
          <i className="ring" />
        </span>
        <div className="cleanup-banner-text">
          <h2>{cleaning ? `Removing ${plural(run.items.length, "place")}…` : "Checking what was freed…"}</h2>
          <p>
            {cleaning
              ? `It runs in the Activity panel. ${state.boot.platform === "Windows" ? "If it asks for a password, type it there." : "If it needs your administrator password, a box on this page asks for it."}`
              : "Measuring those places again."}
          </p>
        </div>
        <Button glyph="terminal" small onClick={onReveal}>
          Show progress
        </Button>
        {close}
      </section>
    );
  }
  const failed = run.exitCode !== 0;
  const unsure = run.items.some(item => item.before === null || item.after === null);
  const gained = run.freed === 0 && unsure && run.freeBefore !== null && run.freeAfter !== null ? Math.max(run.freeAfter - run.freeBefore, 0) : 0;
  const emptied = !failed && run.items.every(item => item.after === 0);
  const title =
    run.freed > 0 ? `Freed ${sizeText(run.freed)}` : gained > 0 ? `Freed about ${sizeText(gained)}` : emptied ? "Removed" : "Nothing was freed";
  const poor = failed || (run.freed === 0 && gained === 0 && !emptied);
  const diskLine =
    run.freeBefore !== null && run.freeAfter !== null
      ? `This disk has ${sizeText(run.freeAfter)} free now. It had ${sizeText(run.freeBefore)} before.`
      : "";
  return (
    <section className={`cleanup-banner ${poor ? "warn" : "good"}`}>
      <span className={`task-mark ${poor ? "failed" : "done"}`}>
        <Icon name={poor ? "alert" : "check"} size={22} />
      </span>
      <div className="cleanup-banner-text">
        <h2>{title}</h2>
        <p>
          {failed && "At least one place could not be removed. "}
          {diskLine}
        </p>
        <ul className="cleanup-outcome">
          {run.items.map(item => (
            <Outcome key={item.key} item={item} />
          ))}
        </ul>
        <small className="dim">Finished at {formatClock(run.finishedAt)}</small>
      </div>
      <Button glyph="terminal" small onClick={onReveal}>
        Show what happened
      </Button>
      {close}
    </section>
  );
}
