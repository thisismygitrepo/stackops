import { useState } from "react";
import { createPortal } from "react-dom";
import type { OpenedFrom } from "../../api/contracts";
import { Icon, toast } from "../../scripts/dom";
import { request, state } from "../../scripts/state";
import { Button } from "./controls";
import { explainButton } from "./explainer/open";
import type { MachinePopup } from "./other_machines";
import { lifetimeWords, STATE_PILLS } from "./other_machines_kit";
import { reason, usePresence } from "./other_machines_presence";
import { confirmAction } from "./overlays";

const LABELS = {
  connected: "",
  reconnecting: "connecting again",
  lost: "connection lost",
  stopped: "stopped",
  silent: "connection lost",
  signed_out: "signed out",
};
const AGAIN = { reconnecting: "Connect now", lost: "Reconnect", stopped: "Start it again" };

async function stopHere(machine: string) {
  const sure = await confirmAction({
    title: `Stop the web UI on ${machine}?`,
    confirm: "Stop it",
    tone: "danger",
    body: "Its running tasks stop with it, and what its tasks printed is gone. This tab then has nothing to show until the machine is opened again.",
  });
  if (sure) await request<void>("POST", "/api/other-machines/stop-here", {}).catch((error: Error) => toast(error.message));
}

type Props = {
  away: OpenedFrom;
  popup?: MachinePopup;
  show: (button: HTMLButtonElement) => void;
};
type MenuProps = Pick<Props, "away"> & ReturnType<typeof usePresence>;

function Menu({ away, view, reconnect }: MenuProps) {
  const { boot } = state;
  const { machine, name } = away;
  const [help] = useState(() => explainButton("other-machines", { small: true }));
  // One button is drawn as the main one: the way back while the connection holds, and making the connection again while it does not.
  const back = (main: boolean) => (
    <a className={main ? "btn primary" : "btn"} href="/">
      <Icon name="back" />
      <span>Back to {name}</span>
    </a>
  );
  const [label, tone] = STATE_PILLS[view.state === "silent" || view.state === "signed_out" ? "lost" : view.state];
  const terminal = "terminal" in view && view.terminal;
  const again = "role" in view && !terminal && view.state !== "connected" && AGAIN[view.state];
  return (
    <>
      <div className="tune-head">
        <h3 className="machine-title">
          <span>{machine}</span>
          <span className={`pill ${tone}`}>{label}</span>
        </h3>
        {help}
      </div>
      {view.state === "connected" ? (
        <>
          <p className="dim">
            You are looking at {boot.user}@{boot.host}, opened from {name}. Tasks you start here run there. StackOps there keeps running if the
            connection drops, and stops by itself after {lifetimeWords(away.idle_stop_seconds)} unused.
          </p>
          <div className="machine-actions">
            {back(true)}
            <button
              type="button"
              className="btn danger"
              title={`Stops StackOps on ${machine} and the tasks it runs`}
              onClick={() => stopHere(machine)}
            >
              <Icon name="power" />
              <span>Stop the web UI there</span>
            </button>
          </div>
        </>
      ) : (
        <>
          <p className={view.state === "reconnecting" ? "machine-reason" : "machine-reason bad"}>{reason(view, away)}</p>
          {terminal && (
            <p className="dim">
              Signing in to {machine} asks a question, which is answered on {name}: go back there and open {machine} again.
            </p>
          )}
          <div className="machine-actions">
            {again && (
              <Button primary glyph="refresh" onClick={reconnect}>
                {again}
              </Button>
            )}
            {back(!again)}
          </div>
        </>
      )}
    </>
  );
}

export default function Away({ away, popup, show }: Props) {
  const { view, reconnect } = usePresence(away);
  const connected = view.state === "connected";
  const waiting = view.state === "reconnecting";
  const title = connected ? `This page shows ${away.machine}, opened from ${away.name}. Click for the way back.` : reason(view, away);
  return (
    <>
      <button
        type="button"
        className={`machine-chip away${waiting ? " reconnecting" : connected ? "" : " down"}${popup ? " open" : ""}`}
        title={title}
        aria-expanded={Boolean(popup)}
        onClick={event => show(event.currentTarget)}
      >
        <span className="machine-glyph">{waiting ? <i className="ring" /> : <Icon name={connected ? "server" : "alert"} size={15} />}</span>
        <span>{away.machine}</span>
        {!connected && <span className="machine-state">{LABELS[view.state]}</span>}
      </button>
      {popup && createPortal(<Menu away={away} view={view} reconnect={reconnect} />, popup.host)}
    </>
  );
}
