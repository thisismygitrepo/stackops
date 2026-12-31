import type { ReactNode } from "react";
import { type Job, pathOf, presetName } from "./words";
import type * as W from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { emojiTile, pill } from "../../../widgets";
import { blurbOf, titleOf } from "../../../words";
import { statusBar } from "./standing";
import type { Receipt } from "./changes";

// `title` and `blurb` stand in for the command's own where what the job does depends on what is there already.
export function JobCard({
  job,
  title,
  blurb,
  reason,
  receipt,
  children,
}: {
  job: Job;
  title?: string;
  blurb?: string;
  reason: string;
  receipt?: Receipt;
  children: ReactNode;
}) {
  const node = state.nodes.get(pathOf(job))!;
  return (
    <article className={`sessions-tmux-job${job === "colours" ? " wide" : ""}${reason ? " off" : ""}`} data-job={job} tabIndex={-1}>
      <header>
        {emojiTile(node.icon || "✨", node.path, 40)}
        <div className="sessions-tmux-job-title">
          <h3>{title ?? titleOf(node)}</h3>
          <p>{blurb ?? blurbOf(node)}</p>
        </div>
      </header>
      <div className="sessions-tmux-job-body">{children}</div>
      {reason && (
        <p className="sessions-tmux-why">
          {icon("alert", 15)}
          <span>{reason}</span>
        </p>
      )}
      {receipt?.job === job && (
        <div className={`sessions-tmux-said ${receipt.tone}`} role="status">
          {receipt.tone === "working" ? <i className="ring" /> : icon(receipt.tone === "good" ? "check" : "alert", 16)}
          <p>{receipt.parts}</p>
        </div>
      )}
    </article>
  );
}

export function PresetButtons({
  presets,
  onPick,
  current,
  off,
  suggested,
}: {
  presets: W.TmuxPreset[];
  onPick: (preset: W.TmuxPreset) => void;
  current: string;
  off: boolean;
  suggested?: string;
}) {
  return (
    <div className="sessions-tmux-presets">
      {presets.map(preset => {
        const mine = preset.name === current;
        return (
          <button
            type="button"
            key={preset.name}
            aria-pressed={mine}
            disabled={off && !mine}
            className={`sessions-tmux-preset${mine ? " current" : !off && suggested === preset.name ? " suggested" : ""}`}
            onClick={() => {
              if (!mine) onPick(preset);
            }}
          >
            {statusBar(preset.colours)}
            <strong>{presetName(preset.name)}</strong>
            <span className="sessions-tmux-preset-tail">{mine ? pill("In use", "good") : <span>Use these</span>}</span>
          </button>
        );
      })}
    </div>
  );
}
