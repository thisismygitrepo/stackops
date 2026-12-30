import type { AppContext } from "../../../context";
import { formatClock, icon } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { backLink } from "../../../space_kit";
import { button } from "../../../widgets";
import { TOOL_PATH } from "./words";

type Props = Pick<AppContext, "activity" | "tools"> & {
  onToggle(): void;
  onRefresh(): void;
  paused: boolean;
  failing: boolean;
  ended: boolean;
  readAt: number;
  loading: boolean;
};

export function Head({ activity, tools, onToggle, onRefresh, paused, failing, ended, readAt, loading }: Props) {
  const state = ended ? "ended" : failing ? "failing" : paused ? "paused" : "live";
  return (
    <header className="view-head">
      <div className="view-title">
        {backLink("#/machine", "Machine")}
        <h1>Processes</h1>
        <p>Everything running on this machine, read again every few seconds. Find what is slowing it down and stop it.</p>
      </div>
      <div className="view-actions">
        <span className="procs-live" data-state={state}>
          <i />
          <strong>{{ ended: "Stopped", failing: "Not updating", paused: "Paused", live: "Live" }[state]}</strong>
          <span>{readAt ? `${state === "live" ? "updated" : "as of"} ${formatClock(readAt)}` : ""}</span>
        </span>
        {agentButton(activity, { commands: [TOOL_PATH] })}
        <button
          type="button"
          className="btn"
          disabled={ended}
          title={paused ? "Follow the machine again" : "Hold the list still, so nothing moves while you read it"}
          onClick={onToggle}
        >
          {paused ? (
            icon("play")
          ) : (
            <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true" className="icon">
              <path d="M9 5v14M15 5v14" />
            </svg>
          )}
          <span>{paused ? "Resume" : "Pause"}</span>
        </button>
        <button
          type="button"
          className={loading ? "icon-btn procs-refresh busy" : "icon-btn procs-refresh"}
          title="Read the list again now"
          aria-label="Read the list again now"
          onClick={onRefresh}
          disabled={ended}
        >
          {icon("refresh")}
        </button>
        {button({
          label: "All options",
          glyph: "sliders",
          title: "The plain form, with every option of the command behind this page",
          onclick: () => tools.open(TOOL_PATH, { plain: true }),
        })}
      </div>
    </header>
  );
}
