import "../../../styles/machine_desktop.css";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DesktopSetupKind, DesktopStatus } from "../../../../api/contracts";
import { Icon, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { Button, Segments } from "../../controls";
import type { PageProps } from "../../Panel";
import { backLink, refreshButton } from "../../space_kit";
import { failureNotice } from "./failure";
import { desktopApi } from "./desktop/api";
import { useDesktopSession } from "./desktop/session";
import { MODES, Setup, SignIn } from "./desktop/setup_view";

const DESKTOP_HASH = "#/machine/desktop";

export function Desktop({ context: { activity }, rest }: PageProps) {
  const session = useDesktopSession();
  const { start, disconnect, badge, phase, peek, fit } = session;
  const [status, setStatus] = useState<DesktopStatus>();
  const [error, setError] = useState<Error>();
  const [port, setPort] = useState<number>();
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const connected = Boolean(session.target);
  const vnc = session.target?.kind === "vnc";
  const target = status?.vnc_targets.find(item => item.port === port);

  const load = useCallback(
    async (autoConnect: boolean, setup?: DesktopSetupKind) => {
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      const { signal } = controller;
      disconnect();
      setBusy(true);
      setError(undefined);
      try {
        if (setup) {
          const { message } = await desktopApi.runSetup(setup, signal);
          if (signal.aborted) return;
          toast(message, "good");
        }
        const result = await desktopApi.status(signal);
        if (signal.aborted) return;
        const first = result.vnc_targets[0];
        setStatus(result);
        setPort(first?.port);
        if (autoConnect && result.vnc_ready && first) start({ kind: "vnc", port: first.port });
      } catch (problem) {
        if (signal.aborted) return;
        const failure = problem instanceof Error ? problem : new Error(String(problem));
        if (setup) toast(failure.message);
        else {
          setStatus(undefined);
          setError(failure);
        }
      } finally {
        if (!signal.aborted) {
          setBusy(false);
          pending.current = null;
        }
      }
    },
    [start, disconnect],
  );

  const autoConnect = rest[0] === "connect";
  useEffect(() => {
    if (autoConnect) history.replaceState(null, "", DESKTOP_HASH);
    void load(autoConnect);
    return () => pending.current?.abort();
  }, [autoConnect, load]);

  function connect() {
    if (status?.vnc_ready && target) start({ kind: "vnc", port: target.port });
    else if (status?.peek_ready) start({ kind: "peek" });
  }

  function fullscreen() {
    if (document.fullscreenElement === stage.current) void document.exitFullscreen().catch(() => {});
    else void stage.current?.requestFullscreen?.().catch(() => {});
  }

  // Which display is shown: before a session it is only a choice, during one it moves the session to that display.
  const display = status && status.vnc_targets.length > 1 && (
    <select
      className="machine-desk-select"
      aria-label="Display"
      value={port}
      onChange={event => {
        const selected = Number(event.target.value);
        setPort(selected);
        if (vnc) start({ kind: "vnc", port: selected });
      }}
    >
      {status.vnc_targets.map(item => (
        <option key={item.port} value={item.port}>
          {item.label}
        </option>
      ))}
    </select>
  );
  const mode = status?.vnc_ready && <Segments options={MODES} chosen={peek ? "peek" : "control"} onPick={mode => session.mode(mode === "peek")} />;

  return (
    <div className="machine-desk">
      <header className="view-head">
        <div className="view-title">
          {backLink("#/machine", "Machine")}
          <h1>Desktop</h1>
          <p>{session.name || "See this machine's screen here, or take its mouse and keyboard."}</p>
        </div>
        <div className="view-actions">
          {agentButton(activity, {
            title: "Desktop",
            about: "This machine's own screen, shown in the browser: watched as pictures, or controlled over VNC once the machine shares its desktop.",
            ideas: ["Set this machine up so I can control its desktop from here"],
          })}
          {!connected && refreshButton(() => load(false))}
        </div>
      </header>
      {connected && (
        <div className="machine-desk-bar">
          <span className={`pill ${badge?.tone ?? ""}`}>{badge?.label}</span>
          {vnc && mode}
          {vnc && display}
          <div className="machine-desk-bar-actions">
            {vnc && (
              <>
                <Button small title="Fit the desktop to this window, or show it at its own size" onClick={session.scale}>
                  {fit ? "Actual size" : "Fit to window"}
                </Button>
                <Button small glyph="key" title="Press Ctrl+Alt+Del on that desktop" disabled={peek || Boolean(phase)} onClick={session.ctrlAltDel}>
                  Ctrl+Alt+Del
                </Button>
                <Button
                  small
                  glyph="copy"
                  title="Send what is on this device's clipboard to that desktop, where it can be pasted"
                  disabled={peek || Boolean(phase)}
                  onClick={session.paste}
                >
                  Send clipboard
                </Button>
              </>
            )}
            <button type="button" className="icon-btn" title="Full screen" aria-label="Full screen" onClick={fullscreen}>
              <Icon name="expand" />
            </button>
            <Button glyph="stop" onClick={disconnect}>
              Disconnect
            </Button>
          </div>
        </div>
      )}
      {connected && (
        <div className="machine-desk-stage" ref={stage}>
          <div key={session.target?.kind} className="machine-desk-screen" ref={session.screen}>
            {!vnc && <canvas className="machine-desk-peek-canvas" ref={session.canvas} width={0} height={0} />}
          </div>
          {phase && (
            <div className="machine-desk-overlay">
              {typeof phase === "string" ? (
                <p className="machine-desk-phase">{phase}</p>
              ) : (
                <SignIn {...phase} submit={session.signIn} cancel={disconnect} />
              )}
            </div>
          )}
        </div>
      )}
      {!connected && (
        <div className="machine-desk-body">
          {error &&
            failureNotice({
              title: "The desktop could not be checked",
              plain: "The server could not tell whether this machine has a desktop to show.",
              error,
              retry: () => load(false),
            })}
          {busy && !status && !error && <div className="skeleton card" />}
          {status && (
            <Setup
              status={status}
              target={target}
              ended={badge}
              busy={busy}
              choices={
                (mode || display) && (
                  <>
                    {display}
                    {mode}
                  </>
                )
              }
              run={kind => load(kind === "start_x11vnc", kind)}
              connect={connect}
            />
          )}
        </div>
      )}
    </div>
  );
}
