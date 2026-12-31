import { useEffect, useState, type CSSProperties } from "react";
import type { AoeSessionSummary, PaneCategory, SessionMultiplexer, TracePaneState, WindowEntry } from "../../../../api/contracts";
import { Icon, toast } from "../../../../scripts/dom";
import type { Activity } from "../../activity";
import { Button } from "../../controls";
import { query } from "../../data";
import { confirmAction } from "../../overlays";
import { avatar, pathChip } from "../../widgets";
import { plural, relativeTime } from "../../words";
import { canSave } from "./save_layout";

export type Session = Partial<Pick<AoeSessionSummary, "agent" | "group" | "status">> & {
  name: string;
  id: string;
  attached?: boolean;
  focused?: boolean;
  last_active?: number;
  idle?: number;
  running?: number;
  unknown?: number;
  exited?: number;
  window_count?: number;
  tab_count?: number;
  pane_count?: number;
  agent_count?: number;
};
export type Summary = { backend: SessionMultiplexer; sessions: Session[] };
export type Command = { ask?: Parameters<typeof confirmAction>[0]; title: string; emoji: string; arguments: string[]; done: string };
type Detail = { windows: WindowEntry[] } | { panes: Omit<TracePaneState, "matched">[] };
type Mood = [string, string];
type Item = { name: string; folder: string; runs: string; mood?: Mood; flag: "--window-id" | "--pane-id"; id: string };
type RowProps = {
  session: Session;
  backend: SessionMultiplexer;
  quietly: (command: Command) => Promise<void>;
  save: (names: string[]) => void;
};
const PANE_MOODS: Partial<Record<PaneCategory, Mood>> = { "idle-shell": ["Idle", ""], running: ["Busy", "accent"], exited: ["Exited", "warn"] };
const CAN_LOOK_INSIDE = new Set<SessionMultiplexer>(["tmux", "zellij", "tuios"]);

function readItems(record: Detail): Item[] {
  if ("windows" in record)
    return record.windows.map(window => ({
      name: window.display_name || `Window ${window.index}`,
      folder: window.cwd,
      runs: window.running_command || window.foreground_command,
      mood:
        window.agent_state !== "none"
          ? [`Agent ${window.agent_state}`, "accent"]
          : window.running_command || window.at_prompt === false
            ? ["Busy", "accent"]
            : window.at_prompt
              ? ["Idle", ""]
              : undefined,
      flag: "--window-id",
      id: window.window_id,
    }));
  return record.panes.map(pane => ({
    name: `${pane.window_name} · pane ${pane.pane_index}`,
    folder: pane.cwd,
    runs: pane.process_name,
    mood: PANE_MOODS[pane.category],
    flag: "--pane-id",
    id: pane.pane_target,
  }));
}

function Inside({ session, backend, quietly }: Omit<RowProps, "save">) {
  const [items, setItems] = useState<Item[]>();
  const [problem, setProblem] = useState("");
  const unit = backend === "tuios" ? "window" : "pane";
  const scope = ["terminal", "kill", session.name, "--backend", backend];
  const closeIdle = () =>
    quietly({
      ask: {
        title: `Close what is idle in “${session.name}”?`,
        body: `Every ${unit} sitting at an empty prompt is closed. If all of them are idle, the session ends.`,
        confirm: "Close idle ones",
        tone: "danger",
      },
      title: `Tidy ${session.name}`,
      emoji: "🧹",
      arguments: [...scope, "--idle"],
      done: `Closed what was idle in “${session.name}”.`,
    });
  const close = (item: Item) =>
    quietly({
      ask: {
        title: `Close “${item.name}”?`,
        body: `Whatever is running in this ${unit} stops. This cannot be undone.`,
        confirm: `Close ${unit}`,
        tone: "danger",
      },
      title: `Close ${item.name}`,
      emoji: "✖️",
      arguments: [...scope, item.flag, item.id],
      done: `Closed “${item.name}”.`,
    });
  useEffect(() => {
    let current = true;
    query<{ sessions: Detail[] }>(["terminal", "summary", "--json", "--session", session.name, "--backend", backend], true)
      .then(({ json }) => {
        if (!current) return;
        if (!json?.sessions.length) throw new Error("This session is no longer running.");
        setItems(readItems(json.sessions[0]));
        setProblem("");
      })
      .catch((error: Error) => {
        if (current) setProblem(error.message);
      });
    return () => {
      current = false;
    };
  }, [session, backend]);
  const idle = items?.some(item => item.mood?.[0] === "Idle");
  return (
    <div className="session-inside">
      {problem ? (
        <p className="dim">{problem}</p>
      ) : !items ? (
        <div className="skeleton row" />
      ) : (
        <>
          <div className="session-inside-head">
            <span className="dim">{plural(items.length, unit)}</span>
            {idle && (
              <Button small className="ghost" onClick={closeIdle}>
                Close idle ones
              </Button>
            )}
          </div>
          <ul>
            {items.map(item => (
              <li key={item.id}>
                <strong title={item.name}>{item.name}</strong>
                <code title={item.runs}>{item.runs}</code>
                <span className="session-mood">{item.mood && <span className={`pill ${item.mood[1]}`}>{item.mood[0]}</span>}</span>
                <span className="session-folder">{item.folder && pathChip(item.folder)}</span>
                <button
                  className="icon-btn danger"
                  type="button"
                  title={`Close this ${unit}`}
                  aria-label={`Close ${item.name}`}
                  onClick={() => close(item)}
                >
                  <Icon name="close" size={14} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// Opens a session in the activity panel, which is what a press on Open does wherever a session is named.
export const openSession = (activity: Activity, name: string, backend: SessionMultiplexer) =>
  activity
    .start({ title: `Session ${name}`, emoji: "📎", arguments: ["terminal", "attach", name, "--backend", backend], interactive: true, reveal: true, wide: true })
    .catch((error: Error) => toast(error.message));

export function Row({ activity, session, backend, quietly, save }: RowProps & { activity: Activity }) {
  const [opened, setOpened] = useState(false);
  const canOpen = CAN_LOOK_INSIDE.has(backend);
  const { name, running, idle } = session;
  const measured = running !== undefined && idle !== undefined;
  const total = Math.max((running ?? 0) + (idle ?? 0) + (session.unknown ?? 0) + (session.exited ?? 0), 1);
  const inUse = session.attached ?? session.focused;
  const facts = [
    session.window_count !== undefined && plural(session.window_count, "window"),
    session.tab_count !== undefined && plural(session.tab_count, "tab"),
    session.pane_count !== undefined && plural(session.pane_count, "pane"),
    session.agent_count && plural(session.agent_count, "agent"),
    session.last_active && `active ${relativeTime(session.last_active)}`,
    session.agent,
    session.group,
  ];
  const end = () =>
    quietly({
      ask: {
        title: `End “${name}”?`,
        body: "Everything running inside this session stops. This cannot be undone.",
        confirm: "End session",
        tone: "danger",
      },
      title: `End ${name}`,
      emoji: "💀",
      arguments: ["terminal", "kill", name, "--backend", backend],
      done: `Ended “${name}”.`,
    });
  return (
    <li>
      <div
        className={canOpen ? "session-row opens" : "session-row"}
        tabIndex={canOpen ? 0 : undefined}
        title={canOpen ? (opened ? "Hide what is inside" : "See what is inside") : undefined}
        aria-expanded={canOpen ? opened : undefined}
        onClick={event => {
          if (canOpen && event.target instanceof Element && !event.target.closest("button")) setOpened(!opened);
        }}
        onKeyDown={event => {
          if (!canOpen || event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
          event.preventDefault();
          setOpened(!opened);
        }}
      >
        {canOpen && (
          <span className="session-fold" aria-hidden="true">
            <Icon name="chevron" size={14} />
          </span>
        )}
        {avatar(name, 36)}
        <div className="session-text">
          <strong title={name}>{name}</strong>
          <span className="dim">{facts.filter(Boolean).join(" · ")}</span>
        </div>
        {measured && (
          <>
            <div className="meter" title={`${running} busy, ${idle} idle`}>
              <i className="busy" style={{ "--share": running / total } as CSSProperties} />
              <i className="idle" style={{ "--share": idle / total } as CSSProperties} />
            </div>
            <span className="session-counts dim">
              {running} busy · {idle} idle
            </span>
          </>
        )}
        {inUse !== undefined ? (
          <span className={inUse ? "pill good" : "pill"} title={inUse ? "A terminal is showing this session" : "No terminal is showing it right now"}>
            {inUse ? "In use" : "In background"}
          </span>
        ) : (
          session.status && <span className="pill">{session.status}</span>
        )}
        <Button small glyph="terminal" title="Open this session here, in the activity panel" onClick={() => openSession(activity, name, backend)}>
          Open
        </Button>
        {canSave(backend) && (
          <button className="icon-btn" type="button" title="Save as a layout" aria-label={`Save ${name} as a layout`} onClick={() => save([name])}>
            <Icon name="layers" />
          </button>
        )}
        <button className="icon-btn danger" type="button" title="End this session" aria-label={`End ${name}`} onClick={end}>
          <Icon name="stop" size={15} />
        </button>
      </div>
      {opened && <Inside session={session} backend={backend} quietly={quietly} />}
    </li>
  );
}
