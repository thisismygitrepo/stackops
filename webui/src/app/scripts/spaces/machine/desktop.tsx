import "../../../styles/machine_desktop.css";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DesktopSetupKind, DesktopStatus } from "../../../../api/contracts";
import { Icon, toast } from "../../../../scripts/dom";
import { Button, Segments } from "../../controls";
import type { PageProps } from "../../Panel";
import { desktopApi } from "./desktop/api";
import { useDesktopSession } from "./desktop/session";
import { Setup, SignIn } from "./desktop/setup_view";

const MODES = [
  ["control", "Full control"],
  ["peek", "Peek only"],
] as const;
const DESKTOP_HASH = "#/machine/desktop";
const INTRO = "Live desktop session with full control by default, or switch to peek-only at any time.";

export function Desktop({ rest }: PageProps) {
  const session = useDesktopSession();
  const { start, disconnect, badge, phase, peek, fit } = session;
  const [status, setStatus] = useState<DesktopStatus>();
  const [error, setError] = useState("");
  const [port, setPort] = useState<number>();
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const connected = Boolean(session.target);
  const vnc = session.target?.kind === "vnc";
  const target = status?.vnc_targets.find(item => item.port === port);
  const canStart = status?.vnc_ready ? Boolean(target) : status?.peek_ready;
  const ready = status?.vnc_ready ? "Ready" : status?.peek_ready ? "Peek ready" : "Setup needed";

  const load = useCallback(
    async (autoConnect: boolean, setup?: DesktopSetupKind) => {
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      const { signal } = controller;
      disconnect();
      setBusy(true);
      setError("");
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
        const message = problem instanceof Error ? problem.message : String(problem);
        if (setup) toast(message);
        else {
          setStatus(undefined);
          setError(message);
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

  return (
    <div className="machine-desk">
      <header className="view-head">
        <div className="view-title">
          <a className="part-back" href="#/machine" title="Back to Machine">
            <Icon name="back" size={18} />
            <span>Machine</span>
          </a>
          <h1>Desktop</h1>
          <p>{session.name || status?.summary || INTRO}</p>
        </div>
        <div className="view-actions">
          <button
            type="button"
            className="icon-btn"
            aria-label="Re-check desktop availability"
            title="Re-check desktop availability"
            disabled={busy}
            onClick={() => load(false)}
          >
            <Icon name="refresh" />
          </button>
        </div>
      </header>
      {status?.has_desktop && (
        <div className="machine-desk-bar">
          <span className={`pill ${badge?.tone ?? ""}`}>{busy ? "Checking…" : (badge?.label ?? ready)}</span>
          {status.vnc_ready && <Segments options={MODES} chosen={peek ? "peek" : "control"} onPick={mode => session.mode(mode === "peek")} />}
          {status.vnc_targets.length > 1 && (
            <select
              className="machine-desk-select"
              aria-label="Desktop display"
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
          )}
          <div className="machine-desk-bar-actions">
            {vnc && (
              <>
                <Button small glyph="expand" title="Toggle viewport scaling" onClick={session.scale}>
                  {fit ? "Fit" : "1:1"}
                </Button>
                <Button
                  small
                  glyph="key"
                  title="Send Ctrl+Alt+Del to the remote desktop"
                  disabled={peek || Boolean(phase)}
                  onClick={session.ctrlAltDel}
                >
                  Ctrl+Alt+Del
                </Button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Send clipboard text to remote desktop"
                  aria-label="Send clipboard text to remote desktop"
                  disabled={peek || Boolean(phase)}
                  onClick={session.paste}
                >
                  <Icon name="copy" />
                </button>
              </>
            )}
            {connected && (
              <button type="button" className="icon-btn" title="Fullscreen desktop" aria-label="Fullscreen desktop" onClick={fullscreen}>
                <Icon name="expand" />
              </button>
            )}
            <Button
              glyph={connected ? "stop" : "play"}
              primary={!connected}
              disabled={busy || (!connected && !canStart)}
              onClick={connected ? disconnect : connect}
            >
              {connected ? "Disconnect" : status.vnc_ready ? "Connect" : "Peek now"}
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
      <div className="machine-desk-body">
        {error && (
          <div className="notice bad" role="alert">
            <span className="notice-glyph">
              <Icon name="alert" size={22} />
            </span>
            <h3>Could not check desktop</h3>
            <p>{error}</p>
          </div>
        )}
        {busy && !status && <div className="skeleton row" />}
        {!connected && status && (
          <Setup
            status={status}
            target={target}
            peek={peek}
            busy={busy}
            run={kind => load(kind === "start_x11vnc", kind)}
            connect={connect}
            refresh={() => load(false)}
          />
        )}
      </div>
    </div>
  );
}
