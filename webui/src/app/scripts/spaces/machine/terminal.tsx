import "../../../styles/machine_terminal.css";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ShellSummary } from "../../../../api/contracts";
import { Icon, tildify, toast } from "../../../../scripts/dom";
import { on, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { consoleText } from "../../console_session";
import { Button } from "../../controls";
import type { PageProps } from "../../Panel";
import { backLink } from "../../space_kit";
import { copyText, notice } from "../../widgets";
import { failureNotice } from "./failure";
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
  const status = disconnected ? "Disconnected" : running ? `Live · ${active.label}` : active.exit_code === 0 ? "Ended" : `Ended with code ${active.exit_code}`;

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
      if (await copyText(consoleText(mounted.current.terminal))) toast("Copied what is on the screen.", "good");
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
          <Button small title="Wipe what is on the screen. The shell keeps running." onClick={() => mounted.current?.terminal.clear()}>
            Clear
          </Button>
          <Button small glyph="copy" title="Copy everything on the screen" onClick={copy}>
            Copy
          </Button>
          <Button
            small
            glyph="close"
            title={running ? "End this shell and whatever is running in it" : "Take this shell off the list"}
            onClick={close}
            disabled={busy}
          >
            Close
          </Button>
        </div>
      </div>
      <div className="machine-term-stage">
        {failure ? <p className="machine-term-error">{failure}</p> : <div ref={pane} className="machine-term-pane" />}
      </div>
    </>
  );
}

// The terminal: a shell on this machine, shown as soon as the page is. One that is still open is picked up again; otherwise a new one starts.
export function Terminal({ context: { activity }, rest }: PageProps) {
  const [shells, setShells] = useState<ShellSummary[]>([]);
  const [selected, select] = useState(rememberedShell);
  const [defaultLabel, setDefaultLabel] = useState("shell");
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState<Error>();
  const active = shells.find(shell => shell.id === selected) ?? shells.findLast(shell => shell.exit_code === null) ?? shells.at(-1);
  const directory = useSyncExternalStore(subscribeDirectory, () => state.settings.workingDirectory);
  const folder = tildify(directory, state.boot.home);

  const onExit = useCallback((ended: ShellSummary) => {
    setShells(previous => previous.map(item => (item.id === ended.id ? ended : item)));
  }, []);

  const startFresh = useCallback(async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      const created = await shellApi.create({ workingDirectory: state.settings.workingDirectory, rows: 30, columns: 110 });
      setShells(previous => [...previous, created]);
      select(created.id);
    } catch (error) {
      setProblem(error instanceof Error ? error : new Error(String(error)));
    } finally {
      setBusy(false);
    }
  }, []);

  const asksNew = rest[0] === "new";
  useEffect(() => {
    const request = new AbortController();
    setBusy(true);
    if (asksNew) history.replaceState(null, "", TERMINAL_HASH);
    shellApi.list(request.signal).then(
      data => {
        if (request.signal.aborted) return;
        setDefaultLabel(data.default_label || "shell");
        setShells(data.shells);
        if (data.shells.some(shell => shell.exit_code === null)) setBusy(false);
        else void startFresh();
      },
      (error: Error) => {
        if (request.signal.aborted) return;
        setProblem(error);
        setBusy(false);
      },
    );
    return () => request.abort();
  }, [asksNew, startFresh]);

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
          {backLink("#/machine", "Machine")}
          <h1>Terminal</h1>
          <p>{active ? `${active.program} · ${tildify(active.working_directory, state.boot.home)}` : `A ${defaultLabel} shell on this machine, in ${folder}.`}</p>
        </div>
        <div className="view-actions">
          {agentButton(activity, {
            title: "Terminal",
            about: "A shell on this machine, shown in the browser. It starts in the working folder chosen at the top of the app.",
            ideas: ["Why does my shell start slowly?"],
          })}
          {active && (
            <Button glyph="plus" primary disabled={busy} title={`Another ${defaultLabel} shell, in ${folder}`} onClick={startFresh}>
              New shell
            </Button>
          )}
        </div>
      </header>
      {active ? (
        <Shell key={active.id} active={active} shells={shells} busy={busy} select={select} close={close} onExit={onExit} />
      ) : busy ? (
        <div className="skeleton card machine-term-wait" />
      ) : (
        <div className="machine-term-empty">
          {problem
            ? failureNotice({ title: "The shell could not be started", plain: "This machine did not start a shell.", error: problem, retry: startFresh })
            : notice({
                glyph: "terminal",
                title: "No shell is open",
                body: `A new ${defaultLabel} shell starts in ${folder}.`,
                action: (
                  <Button glyph="terminal" primary onClick={startFresh}>
                    Open a shell
                  </Button>
                ),
              })}
        </div>
      )}
    </div>
  );
}
