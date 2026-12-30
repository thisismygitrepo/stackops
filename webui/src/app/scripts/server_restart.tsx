import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { RestartStatus } from "../../api/contracts";
import { Icon, icon, toast } from "../../scripts/dom";
import { on, request } from "../../scripts/state";
import { showDialog, openPopover, hasModal } from "./overlays";
import { button } from "./widgets";
import { plural } from "./words";

// Whether the server that answers this page is older than the StackOps code on this machine, and the one way to restart it in place
// (`server_restart_routes.py`). The notice in the top bar, the button a view offers when it could not be read, and the Update page's banner
// are all drawn from here, so there is one restart and one set of words for it.
const ADDRESS = "/api/server/restart";
// A tab that is being looked at asks once a minute, and at once when a task ends or a view fails. An answer costs the server one look at the
// dates of its Python files, a few hundredths of a second, and one look serves every tab that asks within three seconds.
const ASK_EVERY = 60_000;
// While a restart is on its way, and while one waits for tasks to end.
const WATCH_EVERY = 1_000;
const WAIT_EVERY = 5_000;
const SLOW_AFTER = 60_000;

// The server's last answer, null until the first one.
let status: RestartStatus | null = null;
// The server has no restart route at all: it was started before it could restart itself.
let missing = false;
// What a page knows that the dates of the files do not show: it met a route this server does not have, or StackOps was installed again.
let claim = "";
// `started_at` of the server this page was loaded from. Another value means another server answers now.
let served: number | null = null;
// Another server answers and this tab did not reload by itself, because a sheet or a dialog was open.
let replaced = false;
let asking: Promise<void> | null = null;
let timer = 0;
let chip: HTMLDivElement | null = null;
let notify: ((value: ReturnType<typeof sayNow>) => void) | null = null;
let veil: (() => void) | null = null;
let panel: ReturnType<typeof openPopover> | null = null;
let revision = 0;
const listeners = new Set<() => void>();
function subscribe(refresh: () => void) {
  listeners.add(refresh);
  return () => {
    listeners.delete(refresh);
  };
}
const snapshot = () => revision;

const busy = () => status?.phase === "checking" || status?.phase === "restarting";
const older = () => missing || claim !== "" || Boolean(status?.stale);
const styled = () => import("../styles/server_restart.css");

// Asks the server now. Calls made while one is on its way share its answer.
export function checkServer() {
  asking ??= read().finally(() => (asking = null));
  return asking;
}

async function read(): Promise<void> {
  clearTimeout(timer);
  try {
    status = await request<RestartStatus>("GET", ADDRESS);
    missing = false;
  } catch (error) {
    // No such route means the server is older than this page, which is what the notice is for. Any other failure (the server is on its way
    // down or up, the sign-in ended) leaves the last answer standing, and the next ask settles it.
    if (error instanceof Error && "status" in error && error.status === 404) missing = true;
  }
  if (status) {
    served ??= status.started_at;
    if (status.started_at !== served) return carryOn();
  }
  await paint();
  // A tab nobody looks at stops asking, unless a restart is under way: that one it follows, so it carries on when the server is back.
  const pending = status && status.phase !== "idle";
  if (!document.hidden || pending) timer = window.setTimeout(checkServer, busy() ? WATCH_EVERY : pending ? WAIT_EVERY : ASK_EVERY);
}

// The server restarted under this page. The page is loaded again from the new one: same address, same sign-in, and it comes back on the page
// it was on. A sheet or dialog that is open may hold something half typed, so then the notice offers the reload instead.
function carryOn() {
  veil?.();
  veil = null;
  if (hasModal()) {
    replaced = true;
    return paint();
  }
  location.reload();
}

async function restart(when: "now" | "after_tasks") {
  panel?.close();
  try {
    status = await request<RestartStatus>("POST", ADDRESS, { when });
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error));
  }
  await paint();
  checkServer();
}

// What a Restart button does. With nothing running it restarts at once. With tasks running, or other machines open through this server, it
// shows what a restart ends and lets the person choose. The server is asked first, so the choice is made on what runs now.
async function press(anchor: HTMLElement) {
  await checkServer();
  if (!status || missing || !status.available || status.running_tasks > 0 || status.open_machines > 0) openPanel(anchor);
  else restart("after_tasks");
}

function describe() {
  if (missing || !status) {
    return [
      <div className="tune-head">
        <h3>The server is older than this page</h3>
      </div>,
      <p>The web UI server that is running was started before it could restart itself from the page.</p>,
      <p>
        {"Go to the terminal it runs in, press "}
        <kbd>Ctrl</kbd> <kbd>C</kbd>
        {", start it again with "}
        <code>stackops webui</code>
        {" and open the link it prints. From then on this notice has a Restart button."}
      </p>,
    ];
  }
  const { running_tasks: tasks, open_machines: machines } = status;
  const since = new Date(status.started_at * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  const what = [
    status.disk_version !== status.started_version && `StackOps ${status.disk_version} is installed now.`,
    status.changed > 0 && `${plural(status.changed, "file")} of StackOps changed on this machine since then.`,
    !status.stale && claim,
  ]
    .filter(Boolean)
    .join(" ");
  const parts = [
    <div className="tune-head">
      <h3>{status.stale ? "The server is older than its code" : "The server needs a restart"}</h3>
    </div>,
    <p>{`This web UI server started on ${since} with StackOps ${status.started_version}. ${what}${status.stale ? " Pages already use the new files and the server does not, so some pages fail until it restarts." : ""}`}</p>,
    status.changed > 0 && (
      <ul className="restart-files">
        {status.changed_names.map(name => (
          <li>{name}</li>
        ))}
        {status.changed > status.changed_names.length && (
          <li className="dim">{`and ${(status.changed - status.changed_names.length).toLocaleString()} more`}</li>
        )}
      </ul>
    ),
  ];
  if (status.problem) {
    // What the check printed ends with the error itself, so that end is what shows first.
    const said = status.problem_detail && (
      <pre
        ref={el => {
          if (el) el.scrollTop = el.scrollHeight;
        }}
      >
        {status.problem_detail}
      </pre>
    );
    parts.push(
      <div className="restart-problem">
        <strong>{icon("alert", 15)}The last restart did not happen</strong>
        <p>{status.problem}</p>
        {said}
      </div>,
    );
  }
  if (!status.available) {
    parts.push(
      <p>
        This server was not started by the stackops webui command, so it cannot start itself again. Stop it and start it again where it was started.
      </p>,
    );
    return parts;
  }
  parts.push(<p>A restart keeps this address and your sign-in. Open tabs carry on by themselves.</p>);
  if (machines > 0)
    parts.push(
      <p className="restart-ends">{`${plural(machines, "other machine")} ${machines === 1 ? "is" : "are"} open through this server. A restart disconnects ${machines === 1 ? "it" : "them"}. StackOps there keeps running with its tasks; open ${machines === 1 ? "it" : "them"} again from the machine list afterwards.`}</p>,
    );
  const now = button({
    label: tasks === 1 ? "Restart now and stop it" : "Restart now and stop them",
    glyph: "power",
    tone: "danger",
    small: true,
    onclick: () => restart("now"),
  });
  if (status.phase === "waiting") {
    parts.push(
      <p className="restart-ends">{`The server restarts when the ${plural(tasks, "running task")} ${tasks === 1 ? "has" : "have"} finished.`}</p>,
      <div className="dialog-actions">
        {button({ label: "Do not restart", small: true, onclick: () => request("DELETE", ADDRESS).then(checkServer, error => toast(error.message)) })}
        {now}
      </div>,
    );
  } else if (tasks > 0) {
    parts.push(
      <p className="restart-ends">{`${plural(tasks, "task")} ${tasks === 1 ? "is" : "are"} running. A restart ends ${tasks === 1 ? "it" : "them"}.`}</p>,
      <div className="dialog-actions">
        {button({
          label: tasks === 1 ? "Restart when it has finished" : "Restart when they have finished",
          glyph: "clock",
          tone: "primary",
          small: true,
          onclick: () => restart("after_tasks"),
        })}
        {now}
      </div>,
    );
  } else {
    parts.push(
      <div className="dialog-actions">
        {button({
          label: status.problem ? "Try again" : "Restart",
          glyph: "power",
          tone: "primary",
          small: true,
          onclick: () => restart("after_tasks"),
        })}
      </div>,
    );
  }
  return parts;
}

async function openPanel(anchor: HTMLElement) {
  await styled();
  panel = openPopover(anchor, <RestartPanel />, {
    onClose: () => {
      panel = null;
    },
  });
}

function RestartPanel() {
  useSyncExternalStore(subscribe, snapshot);
  return <div className="tune-panel restart-panel">{describe()}</div>;
}

function Restarting() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="restart-veil">
      <i className="ring" />
      <h2>Restarting the web UI server</h2>
      <p>The code on disk is loaded once as a check, then the server starts again on it. This page carries on by itself.</p>
      {slow && <p>It has not come back yet. The terminal it runs in says why.</p>}
    </div>
  );
}

// What the notice in the top bar says, or null while there is nothing to say.
function sayNow() {
  if (replaced) return { tone: "calm", glyph: "refresh", text: "Server restarted", action: "Reload", run: () => location.reload() };
  if (status?.phase === "waiting")
    return { tone: "calm", glyph: "clock", text: `Restarts after ${plural(status.running_tasks, "task")}`, action: "Change", run: openPanel };
  if (status?.problem) return { tone: "bad", glyph: "alert", text: "Restart did not happen", action: "Why", run: openPanel };
  if (missing) return { tone: "", glyph: "power", text: "Server older than this page", action: "What to do", run: openPanel };
  if (older()) return { tone: "", glyph: "power", text: "Server out of date", action: "Restart", run: press };
  return null;
}

async function paint() {
  const say = sayNow();
  if (say || busy()) await styled();
  notify?.(say);
  revision++;
  listeners.forEach(refresh => refresh());
  if (busy() && !veil) {
    void showDialog({ label: "Restarting the web UI server", size: "small", canDismiss: () => false, holdsWork: () => true }, close => {
      veil = close;
      return <Restarting />;
    });
  } else if (!busy() && veil) {
    veil();
    veil = null;
    if (status?.problem && chip) openPanel(chip);
  }
}

// The notice in the top bar. It is there only while there is something to say: the server is older than the code on this machine, a restart
// waits for tasks, or one did not happen.
export function RestartChip() {
  const [say, setSay] = useState(sayNow);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    notify = setSay;
    const checkVisible = () => {
      if (!document.hidden || busy() || status?.phase === "waiting") void checkServer();
      else clearTimeout(timer);
    };
    const unsubscribe = on("data-stale", checkVisible);
    document.addEventListener("visibilitychange", checkVisible);
    checkVisible();
    return () => {
      clearTimeout(timer);
      notify = null;
      unsubscribe();
      document.removeEventListener("visibilitychange", checkVisible);
    };
  }, []);
  return (
    <div
      ref={element => {
        chip = host.current = element;
      }}
      className={"restart-chip " + (say?.tone ?? "")}
      hidden={!say}
      role="status"
    >
      {say && (
        <>
          <button className="restart-chip-words" type="button" title="Show server changes" onClick={() => openPanel(host.current!)}>
            <Icon name={say.glyph} size={15} />
            <span>{say.text}</span>
          </button>
          <button className="btn primary small" type="button" onClick={() => say.run(host.current!)}>
            {say.action}
          </button>
        </>
      )}
    </div>
  );
}

// The Restart button for a view. Without `reason` it is for a view that could not be read, where an old server is one possible cause: it
// shows only once the server is known to be older than its code, and the server is asked about that now. With `reason`, the view knows a
// restart is due (the Update page after an update, a view that met a route the server lacks): the button shows at once, and the notice in
// the top bar comes up with that reason.
function RestartOffer({ reason }: { reason: string }) {
  useSyncExternalStore(subscribe, snapshot);
  useEffect(() => {
    if (reason) claim = reason;
    void checkServer();
  }, [reason]);
  return button({
    label: "Restart the web UI",
    glyph: "power",
    tone: "primary",
    small: true,
    title: "Restarts the server in place. This address and your sign-in stay.",
    className: "restart-offer",
    hidden: !reason && !older(),
    onclick: event => press(event.currentTarget),
  });
}
export const restartOffer = (reason = "") => <RestartOffer reason={reason} />;
export const orRestart = (...actions: React.ReactNode[]) => (
  <div className="dialog-actions">
    {actions}
    {restartOffer()}
  </div>
);

// For a view that met a route this server does not have and only has room for words. Brings up the notice in the top bar, where the button is.
export function olderServer() {
  claim = "A page asked this server for something it does not have.";
  void checkServer();
  return "The web UI server is older than this page. Restart it with the notice at the top of the page, then open this again.";
}
