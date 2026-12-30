import "../../../styles/machine_terminal.css";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ShellSummary } from "../../../../api/contracts";
import { Icon, tildify, toast } from "../../../../scripts/dom";
import { on, state } from "../../../../scripts/state";
import { consoleText } from "../../console_session";
import { Button } from "../../controls";
import type { PageProps } from "../../Panel";
import { copyText } from "../../widgets";
import { shellApi } from "./terminal/api";
import { mountShellSession } from "./terminal/session";

const TERMINAL_HASH = "#/machine/terminal";
const subscribeDirectory = (notify: () => void) => on("workingDirectory", notify);
type Session = Awaited<ReturnType<typeof mountShellSession>>;
let rememberedShell: string | undefined;

interface ShellProps {
  active: ShellSummary;
  shells: ShellSummary[];
  busy: boolean;
  select(id: string): void;
  close(): void;
  onExit(summary: ShellSummary): void;
}

function Shell({ active, shells, busy, select, close, onExit }: ShellProps) {
  const pane = useRef<HTMLDivElement>(null);
  const mounted = useRef<Session>(null);
  const [disconnected, setDisconnected] = useState(false);
  const [failure, setFailure] = useState("");
  const running = active.exit_code === null;
  const status = disconnected ? "Disconnected" : running ? `Live · ${active.label}` : active.exit_code === 0 ? "Exited" : `Exit ${active.exit_code}`;

  useEffect(() => {
    const host = pane.current!;
    let closed = false;
    rememberedShell = active.id;
    const onDrop = () => {
      if (!closed) setDisconnected(true);
    };
    mountShellSession({ pane: host, shellId: active.id, onExit, onDrop }).then(
      session => {
        if (closed) session?.dispose();
        else if (!session) onDrop();
        else mounted.current = session;
      },
      () => {
        if (!closed) {
          setFailure("The terminal could not be loaded. Check the connection and try again.");
          onDrop();
        }
      },
    );
    return () => {
      closed = true;
      mounted.current?.dispose();
      mounted.current = null;
    };
  }, [active.id, onExit]);

  async function copy() {
    if (!mounted.current) return;
    try {
      if (await copyText(consoleText(mounted.current.terminal))) toast("Copied terminal output.", "good");
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <>
      <div className="machine-term-bar">
        <span className={`pill ${disconnected ? "warn" : running ? "good" : ""}`}>{status}</span>
        <div className="machine-term-tabs" hidden={shells.length <= 1}>
          {shells.map((shell, index) => (
            <button
              key={shell.id}
              className={`machine-term-tab${active.id === shell.id ? " active" : ""}`}
              type="button"
              aria-pressed={active.id === shell.id}
              disabled={busy}
              onClick={() => (active.id === shell.id ? mounted.current?.terminal.focus() : select(shell.id))}
            >
              <Icon name="terminal" size={13} />
              <span>
                {shell.label} #{index + 1}
              </span>
              <i className={`machine-term-dot${shell.exit_code === null ? " live" : ""}`} />
            </button>
          ))}
        </div>
        <div className="machine-term-bar-actions">
          <button type="button" className="icon-btn" title="Clear screen" aria-label="Clear screen" onClick={() => mounted.current?.terminal.clear()}>
            <Icon name="trash" />
          </button>
          <button type="button" className="icon-btn" title="Copy terminal output" aria-label="Copy terminal output" onClick={copy}>
            <Icon name="copy" />
          </button>
          <Button glyph="close" onClick={close} disabled={busy}>
            Close shell
          </Button>
        </div>
      </div>
      <div className="machine-term-stage">
        {failure ? <p className="machine-term-error">{failure}</p> : <div ref={pane} className="machine-term-pane" />}
      </div>
    </>
  );
}

export function Terminal({ rest }: PageProps) {
  const [shells, setShells] = useState<ShellSummary[]>([]);
  const [selected, select] = useState(rememberedShell);
  const [defaultLabel, setDefaultLabel] = useState("shell");
  const [busy, setBusy] = useState(true);
  const active = shells.find(shell => shell.id === selected) ?? shells.findLast(shell => shell.exit_code === null) ?? shells.at(-1);
  const directory = useSyncExternalStore(subscribeDirectory, () => state.settings.workingDirectory);
  const folder = tildify(directory, state.boot.home);

  const onExit = useCallback((ended: ShellSummary) => {
    setShells(previous => previous.map(item => (item.id === ended.id ? ended : item)));
  }, []);

  const startFresh = useCallback(async () => {
    setBusy(true);
    try {
      const created = await shellApi.create({ workingDirectory: state.settings.workingDirectory, rows: 30, columns: 110 });
      setShells(previous => [...previous, created]);
      select(created.id);
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const request = new AbortController();
    setBusy(true);
    shellApi.list(request.signal).then(
      data => {
        if (request.signal.aborted) return;
        setDefaultLabel(data.default_label || "shell");
        setShells(data.shells);
        if (rest[0] === "new" && location.hash !== TERMINAL_HASH) {
          history.replaceState(null, "", TERMINAL_HASH);
          void startFresh();
        } else setBusy(false);
      },
      (error: Error) => {
        if (request.signal.aborted) return;
        toast(error.message);
        setBusy(false);
      },
    );
    return () => request.abort();
  }, [rest, startFresh]);

  async function close() {
    if (!active || busy) return;
    setBusy(true);
    try {
      await shellApi.remove(active.id);
      const remaining = shells.filter(shell => shell.id !== active.id);
      setShells(remaining);
      select(remaining.at(-1)?.id);
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="machine-term">
      <header className="view-head">
        <div className="view-title">
          <a className="part-back" title="Back to Machine" href="#/machine">
            <Icon name="back" size={18} />
            <span>Machine</span>
          </a>
          <h1>Terminal</h1>
          <p>
            {active
              ? `${active.program} · ${tildify(active.working_directory, state.boot.home)}`
              : `Fresh interactive ${defaultLabel} login shell in ${folder}.`}
          </p>
        </div>
        <div className="view-actions">
          <Button glyph="plus" primary disabled={busy} onClick={startFresh}>
            New shell
          </Button>
        </div>
      </header>
      {active ? (
        <Shell key={active.id} active={active} shells={shells} busy={busy} select={select} close={close} onExit={onExit} />
      ) : (
        <div className="machine-term-empty">
          <div className="notice">
            <span className="notice-glyph">
              <Icon name="terminal" size={22} />
            </span>
            <h3>Interactive login shell</h3>
            <p>
              Open a fresh {defaultLabel} login session in {folder}. Works on both headed and headless machines.
            </p>
            <Button glyph="terminal" primary disabled={busy} onClick={startFresh}>
              Start login shell
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
