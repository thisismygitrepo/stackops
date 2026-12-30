import type { MountRun } from "./model";
import { formatClock, icon } from "../../../../../scripts/dom";
import { button, iconButton, pathChip } from "../../../widgets";

// What a mount is doing, and afterwards whether it worked and where the device is now.
export function mountBanner(run: MountRun, { onReveal, onDismiss }: { onReveal(): void; onDismiss(): void }) {
  if (run.phase !== "done") {
    return (
      <section className="mount-banner working">
        <span className="task-mark">
          <i className="ring" />
        </span>
        <div className="mount-banner-text">
          <h2>{`Mounting ${run.name}…`}</h2>
          <p>
            {run.asks
              ? `It runs in the Activity panel. ${run.admin ? "A box on this page asks for your administrator password. Any other password is typed in the panel." : "If it asks for a password, type it there."}`
              : "It runs in the Activity panel and takes a moment."}
          </p>
        </div>
        {button({ label: "Show progress", glyph: "terminal", small: true, onclick: onReveal })}
        {iconButton("close", "Stop waiting for it", onDismiss)}
      </section>
    );
  }
  const mounted = run.result === "mounted";
  const stopped = run.result === "stopped";
  const title = mounted ? `${run.name} is mounted` : stopped ? `Mounting ${run.name} was stopped` : `${run.name} was not mounted`;
  const lines = mounted
    ? [
        run.place ? (
          <p key="place" className="mount-banner-place">
            {"It is at "}
            {pathChip(run.place)}
          </p>
        ) : (
          <p key="system">The system chose the place. If the list does not show it yet, press Refresh.</p>
        ),
      ]
    : stopped
      ? [<p key="stopped">It was stopped before it finished.</p>]
      : [
          <p key="reason">{run.reason || "The Activity panel shows what went wrong."}</p>,
          <p key="choices">The choices are still here. Change them and try again.</p>,
        ];
  return (
    <section className={`mount-banner ${mounted ? "good" : stopped ? "" : "warn"}`}>
      <span className={`task-mark ${mounted ? "done" : stopped ? "stopped" : "failed"}`}>
        {icon(mounted ? "check" : stopped ? "stop" : "alert", 22)}
      </span>
      <div className="mount-banner-text">
        <h2>{title}</h2>
        {lines}
        <small className="dim">{`Finished at ${formatClock(run.finishedAt)}`}</small>
      </div>
      {button({ label: "Show what happened", glyph: "terminal", small: true, onclick: onReveal })}
      {iconButton("close", "Dismiss", onDismiss)}
    </section>
  );
}
