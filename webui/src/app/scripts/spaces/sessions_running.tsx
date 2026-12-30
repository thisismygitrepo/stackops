import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { AoeSessionSummary, PaneCategory, SessionMultiplexer, TracePaneState, WindowEntry } from "../../../api/contracts";
import { Icon, toast } from "../../../scripts/dom";
import type { Activity } from "../activity";
import { Button } from "../controls";
import { markStale, query } from "../data";
import type { LiveOptions } from "../live_panel";
import { LiveCommand } from "../LiveCommand";
import { missingProgram } from "../missing_program";
import { rise } from "../motion";
import { confirmAction } from "../overlays";
import { avatar, notice, pathChip } from "../widgets";
import { plural, relativeTime } from "../words";

type Session = Partial<Pick<AoeSessionSummary, "agent" | "group" | "status">> & {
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
type Summary = { backend: SessionMultiplexer; sessions: Session[] };
type Detail = { windows: WindowEntry[] } | { panes: Omit<TracePaneState, "matched">[] };
type Mood = [string, string];
type Item = { name: string; folder: string; runs: string; mood?: Mood; flag: "--window-id" | "--pane-id"; id: string };
type Command = { ask?: Parameters<typeof confirmAction>[0]; title: string; emoji: string; arguments: string[]; done: string };
type RowProps = { session: Session; backend: SessionMultiplexer; quietly: (command: Command) => Promise<void> };
const EXPORTABLE = new Set(["tmux", "herdr", "tuios", "zellij"]);
const PANE_MOODS: Partial<Record<PaneCategory, Mood>> = { "idle-shell": ["Idle", ""], running: ["Busy", "good"], exited: ["Exited", "warn"] };
const options: LiveOptions = {
  title: "Running now",
  path: "terminal summary",
  extra: ["--json"],
  locked: ["session", "choose_session", "show_tabs"],
  explain: error => missingProgram(error, "Sessions are kept by a program for the terminal, and the one this machine uses is not here."),
};
const count = ({ sessions, backend }: Summary) => (sessions.length ? `${plural(sessions.length, "session")} · ${backend}` : "");

export async function userLayoutPath() {
  const { json } = await query<{ user: { path: string } }>(["terminal", "path"]);
  if (!json?.user.path) throw new Error("The path to your layouts could not be read.");
  return json.user.path;
}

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
            ? ["Busy", "good"]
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

function Inside({ session, backend, quietly }: RowProps) {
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
        if (!json?.sessions.length) throw new Error("The session is no longer running.");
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
            <Button small className="ghost" onClick={closeIdle}>
              Close idle ones
            </Button>
          </div>
          <ul>
            {items.map(item => (
              <li key={item.id}>
                <strong>{item.name}</strong>
                <code>{item.runs}</code>
                {item.mood && <span className={`pill ${item.mood[1]}`}>{item.mood[0]}</span>}
                {item.folder && pathChip(item.folder)}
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

function Row({ activity, session, backend, quietly }: RowProps & { activity: Activity }) {
  const [opened, setOpened] = useState(false);
  const canOpen = backend === "tmux" || backend === "zellij" || backend === "tuios";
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
  const attach = () =>
    activity.start({
      title: `Session ${name}`,
      emoji: "📎",
      arguments: ["terminal", "attach", name, "--backend", backend],
      interactive: true,
      reveal: true,
      wide: true,
    });
  const end = async () => {
    const sure = await confirmAction({
      title: `End “${name}”?`,
      body: "Everything running inside this session stops. This cannot be undone.",
      confirm: "End session",
      tone: "danger",
    });
    if (sure)
      await activity.start({
        title: `End ${name}`,
        emoji: "💀",
        arguments: ["terminal", "kill", name, "--backend", backend],
        interactive: true,
        reveal: true,
      });
  };
  const save = async () => {
    try {
      const [path, replaces] = await Promise.all([
        userLayoutPath(),
        query<{ layouts: { name: string }[] }>(["terminal", "list", "--json", "--source", "user"], true).then(
          ({ json }) => json?.layouts.some(layout => layout.name === name),
          () => false,
        ),
      ]);
      await quietly({
        ask: replaces
          ? {
              title: `Replace the layout “${name}”?`,
              body: "One of your saved layouts already has this name. Saving again replaces it with what the session holds now.",
              confirm: "Replace",
            }
          : undefined,
        title: `Save ${name} as a layout`,
        emoji: "💾",
        arguments: ["terminal", "export", "--sessions", name, "--output", path, "--merge", "--backend", backend],
        done: `Saved “${name}” to your layouts.`,
      });
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    }
  };
  return (
    <li>
      <div
        className={canOpen ? "session-row opens" : "session-row"}
        tabIndex={canOpen ? 0 : undefined}
        title={canOpen ? "See what is inside" : undefined}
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
        {avatar(name, 40)}
        <div className="session-text">
          <strong>{name}</strong>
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
          <span className={inUse ? "pill good" : "pill"}>{inUse ? "In use" : "In background"}</span>
        ) : (
          session.status && <span className="pill">{session.status}</span>
        )}
        <button className="icon-btn" type="button" title="Open this session here" aria-label="Open this session here" onClick={attach}>
          <Icon name="terminal" />
        </button>
        {EXPORTABLE.has(backend) && (
          <button className="icon-btn" type="button" title="Save as a layout" aria-label="Save as a layout" onClick={save}>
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

function SessionList({ summary, activity, quietly }: { summary: Summary; activity: Activity; quietly: RowProps["quietly"] }) {
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    if (list.current) rise(list.current);
  }, []);
  const { backend, sessions } = summary;
  if (!sessions.length) return notice({ glyph: "layers", title: "Nothing is running", body: "Launch a layout above to start a session." });
  return (
    <ul className="session-list" ref={list}>
      {sessions.map(session => (
        <Row key={`${backend}:${session.id}`} session={session} backend={backend} activity={activity} quietly={quietly} />
      ))}
    </ul>
  );
}

export function RunningSessions({ activity }: { activity: Activity }) {
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const quietly = async ({ ask, title, emoji, arguments: args, done }: Command) => {
    if (pending.current) return;
    pending.current = true;
    try {
      if (ask && !(await confirmAction(ask))) return;
      setBusy(true);
      const run = await activity.start({ title, emoji, arguments: args, interactive: false, reveal: false });
      const outcome = await run.done;
      if (outcome.exit_code !== 0) return activity.reveal(run.id);
      void activity.remove(run.id);
      toast(done, "info");
      markStale();
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return (
    <LiveCommand options={options} count={count} busy={busy}>
      {summary => <SessionList summary={summary} activity={activity} quietly={quietly} />}
    </LiveCommand>
  );
}
