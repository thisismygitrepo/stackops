import { useCallback, useEffect, useMemo, useState } from "react";
import type { LinkView, MachineRow, MachineStep, MachineSummary } from "../../api/contracts";
import { Icon, toast } from "../../scripts/dom";
import { request } from "../../scripts/state";
import type { Activity } from "./activity";
import { Button } from "./controls";
import { explainButton } from "./explainer/open";
import type { MachinePopup } from "./other_machines";
import { connect, offer, STEPS } from "./other_machines_connect";
import { disconnectMachine, lifetimeWords, linkWords, STATE_PILLS, stopMachine } from "./other_machines_kit";

const USED_KEY = "stackops-webui-machines-used";
const FILTER_FROM = 8;
const WATCH_MILLISECONDS = 1000;
type Answer = { here: MachineSummary; closed: string | null; machines: MachineRow[]; idle_stop_seconds: number };
type Busy = { name: string; note: string };
type Problem = { message: string; step?: MachineStep };
type RowProps = {
  machine: MachineRow;
  opening: Busy | null;
  lifetime: string;
  problem?: Problem;
  open: (machine: MachineRow, step: MachineStep | null) => void;
};

function Row({ machine, opening, lifetime, problem, open }: RowProps) {
  const [why, setWhy] = useState("");
  const { name, link, there } = machine;
  const busy = opening?.name === name;
  const connected = link?.state === "connected";
  const step = !opening && problem?.step;
  const detail = there ? `${there.user}@${there.name} · ${there.platform}` : machine.address !== name ? machine.address : "";
  const waits = opening ? (busy ? `${name} is being opened.` : `Wait until ${opening.name} has opened.`) : "";
  const noStop = connected
    ? ""
    : link?.state === "stopped"
      ? `The web UI on ${name} is stopped already.`
      : `Connect to ${name} first. Its web UI is asked to stop through the connection.`;
  const title = connected
    ? `Go to ${name}`
    : link?.state === "stopped"
      ? `Start the web UI on ${name} again`
      : link
        ? `Connect to ${name} again`
        : `Open the StackOps web UI of ${name} over SSH in this tab`;
  const lockable = (style: string, reason: string, run: () => void) => {
    if (!reason) return { className: style, onClick: run };
    const show = () => setWhy(reason);
    const hide = () => setWhy("");
    return {
      className: `${style} locked`,
      "aria-disabled": true,
      onPointerEnter: show,
      onFocus: show,
      onClick: show,
      onPointerLeave: hide,
      onBlur: hide,
    };
  };
  return (
    <div className="machine-entry">
      <div className="machine-row">
        <button type="button" title={title} {...lockable(busy ? "machine-open busy" : "machine-open", waits, () => open(machine, null))}>
          <Icon name="server" />
          <span className="machine-text">
            <strong>{name}</strong>
            {detail && <span>{detail}</span>}
          </span>
          {busy ? (
            <i className="ring" />
          ) : link ? (
            <span className={`pill ${STATE_PILLS[link.state][1]}`}>{STATE_PILLS[link.state][0]}</span>
          ) : (
            <Icon name="chevron" size={15} />
          )}
        </button>
        {link && (
          <>
            <button
              type="button"
              title={`Disconnect ${name}. Its web UI keeps running there.`}
              aria-label={`Disconnect ${name}`}
              {...lockable("icon-btn", waits, () => disconnectMachine(machine, lifetime))}
            >
              <Icon name="plug" />
            </button>
            <button
              type="button"
              title={`Stop the web UI on ${name}`}
              aria-label={`Stop the web UI on ${name}`}
              {...lockable("icon-btn", waits || noStop, () => stopMachine(machine))}
            >
              <Icon name="power" />
            </button>
          </>
        )}
      </div>
      {why && (why === waits || why === noStop) && <p className="machine-why">{why}</p>}
      {busy && <p className="machine-note">{opening.note}</p>}
      {!busy && link && !connected && (
        <p className={`machine-note${link.state === "lost" ? " machine-problem" : link.state === "reconnecting" ? " warn" : ""}`}>
          {linkWords(link)}
        </p>
      )}
      {problem && <p className="machine-problem">{problem.message}</p>}
      {step && (
        <div className="machine-offer">
          <Button small glyph={STEPS[step].glyph} title={STEPS[step].title} onClick={() => open(machine, step)}>
            {STEPS[step].label} on {name}
          </Button>
        </div>
      )}
    </div>
  );
}

export default function Menu({ popup, activity }: { popup: MachinePopup; activity: Activity }) {
  const [answer, setAnswer] = useState<Answer>();
  const [error, setError] = useState("");
  const [opening, setOpening] = useState<Busy | null>(null);
  const [problems, setProblems] = useState(() => new Map<string, Problem>());
  const [used] = useState<string[]>(() => JSON.parse(localStorage.getItem(USED_KEY) ?? "[]"));
  const [help] = useState(() => explainButton("other-machines", { small: true }));
  const [text, setText] = useState("");
  const open = useCallback(
    async (machine: MachineRow, step: MachineStep | null) => {
      const { name } = machine;
      setProblems(previous => {
        const next = new Map(previous);
        next.delete(name);
        return next;
      });
      try {
        const { address } = await connect(machine, step, activity, popup, note => setOpening({ name, note }));
        localStorage.setItem(USED_KEY, JSON.stringify([name, ...used.filter(item => item !== name)]));
        location.href = address;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!popup.host.isConnected || popup.host.closest(".closing")) return toast(message);
        const next = offer(error);
        setOpening(null);
        setProblems(previous => new Map(previous).set(name, { message, step: next === "install" || next === "update" ? next : undefined }));
      }
    },
    [activity, popup, used],
  );

  useEffect(() => {
    const controller = new AbortController();
    request<Answer>("GET", "/api/other-machines", undefined, controller.signal).then(
      result => {
        if (controller.signal.aborted) return;
        setAnswer(result);
        const { wanted } = popup;
        if (!wanted) return;
        const machine = result.machines.find(candidate => candidate.name === wanted);
        if (machine) void open(machine, null);
        else if (result.closed === null) setError(`Your SSH config has no machine named ${wanted}.`);
      },
      (error: Error) => {
        if (!controller.signal.aborted) setError(error.message);
      },
    );
    return () => controller.abort();
  }, [open, popup]);

  useEffect(() => {
    if (!answer || opening || !answer.machines.some(machine => machine.link?.state === "reconnecting")) return;
    let timer: number | undefined;
    const controller = new AbortController();
    async function watch() {
      const { signal } = controller;
      try {
        const { links } = await request<{ links: Record<string, LinkView> }>("GET", "/api/other-machines/links", undefined, signal);
        if (!signal.aborted)
          setAnswer(
            previous =>
              previous && {
                ...previous,
                machines: previous.machines.map(machine => ({ ...machine, link: links[machine.name] ?? null })),
              },
          );
      } catch (error) {
        if (!signal.aborted) setError(error instanceof Error ? error.message : String(error));
      }
    }
    function schedule() {
      window.clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(watch, WATCH_MILLISECONDS);
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [answer, opening]);

  const ranked = useMemo(() => {
    const positions = new Map(used.map((name, i) => [name, i]));
    const rank = (machine: MachineRow) => (machine.link ? -1 : (positions.get(machine.name) ?? used.length));
    return answer?.machines.toSorted((a, b) => rank(a) - rank(b)) ?? [];
  }, [answer, used]);
  const term = text.trim().toLowerCase();
  const shown = term ? ranked.filter(machine => `${machine.name} ${machine.address}`.toLowerCase().includes(term)) : ranked;
  const lifetime = answer ? lifetimeWords(answer.idle_stop_seconds) : "";
  return (
    <>
      <div className="tune-head">
        <h3>Machines</h3>
        {help}
      </div>
      {!answer && !error && <p className="dim">Reading your SSH config…</p>}
      {answer && (
        <>
          <p className="dim">
            {answer.closed ??
              `Pick a machine from your SSH config. Its StackOps web UI is found or started over SSH, and this tab shows it. It keeps running there when the connection drops, and stops by itself after ${lifetime} with no page open and no task running.`}
          </p>
          {answer.machines.length >= FILTER_FROM && (
            <label className="search-input">
              <Icon name="search" size={15} />
              <input
                type="search"
                autoFocus
                placeholder="Find a machine"
                aria-label="Find a machine"
                autoComplete="off"
                spellCheck={false}
                value={text}
                onChange={event => setText(event.target.value)}
              />
            </label>
          )}
          <div className="machine-list">
            <div className="machine-row">
              <span className="machine-open">
                <Icon name="monitor" />
                <span className="machine-text">
                  <strong>{answer.here.name}</strong>
                  <span>
                    {answer.here.user} · {answer.here.platform}
                  </span>
                </span>
                <span className="pill accent">This page</span>
              </span>
            </div>
            {shown.map(machine => (
              <Row key={machine.name} machine={machine} opening={opening} lifetime={lifetime} problem={problems.get(machine.name)} open={open} />
            ))}
            {answer.closed === null && !shown.length && (
              <p className="dim machine-note">{ranked.length ? "No machine matches." : "Your SSH config names no machines."}</p>
            )}
          </div>
        </>
      )}
      {error && <p className="machine-problem">{error}</p>}
    </>
  );
}
