import { useState } from "react";
import { icon } from "../../../../../scripts/dom";
import { Segments } from "../../../controls";
import { type StopChoice, ancestors, descendants } from "./model";
import { showDialog } from "../../../overlays";
import { button, glyphTile, pill } from "../../../widgets";
import { ROLES, memoryText, processCount } from "./words";

const WAYS = {
  quit: {
    verb: "Stop",
    one: "It is asked to quit, so it can save its work and close. It is free to ignore the request.",
    many: "Each one is asked to quit, so it can save its work and close. A process is free to ignore the request.",
  },
  force: {
    verb: "Force stop",
    one: "It is ended at once and saves nothing. Use this when asking did not work.",
    many: "Each one is ended at once and saves nothing. Use this when asking did not work.",
  },
};

// The last stop before anything is ended: every process by name, what stopping it costs, and the way it will be stopped.
// Resolves to null when the person backs out, or to `{ processes, force }` with the processes in the order they will be stopped.
type Props = StopChoice & { ask: React.ReactNode };
export function confirmStop(props: Props) {
  return showDialog<StopChoice>({ label: "Stop processes", size: "procs-confirm" }, close => <Confirm {...props} close={close} />);
}
function Confirm({ processes, force, ask, close }: Props & { close(value?: StopChoice): void }) {
  const chosen = new Set(processes);
  // What the chosen ones started and would leave running: stopping a process does not stop these with it.
  const started = [...new Set(processes.flatMap(descendants))].filter(process => !chosen.has(process) && process.lock === "");
  const [way, setWay] = useState<"force" | "quit">(force ? "force" : "quit");
  const [withStarted, setWithStarted] = useState(false);
  const [agree, setAgree] = useState(false);
  const all = [...processes, ...(withStarted ? started : [])]
    .map(process => ({ process, depth: ancestors(process).length }))
    .sort((left, right) => left.depth - right.depth)
    .map(item => item.process);

  const subject = all.length === 1 ? all[0].name : processCount(all.length);
  const risky = all.filter(process => ROLES[process.role]?.risky);
  const hosts = risky.some(process => process.role !== "system");
  return (
    <>
      <header className="procs-confirm-head">
        {glyphTile("stop", 350, 46)}
        <div>
          <h2>
            {WAYS[way].verb} {subject}?
          </h2>
          <p>{WAYS[way][all.length === 1 ? "one" : "many"]}</p>
        </div>
      </header>
      <Segments
        options={
          [
            ["quit", "Ask to quit"],
            ["force", "Force stop"],
          ] as const
        }
        chosen={way}
        onPick={setWay}
      />
      <ul className="procs-confirm-list">
        {all.map(process => {
          const role = ROLES[process.role];
          return (
            <li key={process.key}>
              <strong>{process.name}</strong>
              <span className="dim">{`ID ${process.pid} · ${process.user}${chosen.has(process) ? "" : ` · started by ${process.parentRef!.name}`}`}</span>
              {role ? pill(role.label, role.risky ? "bad" : "accent") : <span />}
              <b className="num">{memoryText(process.memory)}</b>
              {role && <p>{role.warning}</p>}
            </li>
          );
        })}
      </ul>
      {started.length > 0 && (
        <label className="procs-family">
          <input
            className="procs-check"
            type="checkbox"
            checked={withStarted}
            onChange={event => {
              setWithStarted(event.target.checked);
              setAgree(false);
            }}
          />
          <span>
            Also stop the {processCount(started.length)} {processes.length === 1 ? "it" : "they"} started
          </span>
        </label>
      )}
      {risky.length > 0 && (
        <label className="procs-ack">
          <input className="procs-check" type="checkbox" checked={agree} onChange={event => setAgree(event.target.checked)} />
          <span>{hosts ? "I understand that this page can stop working." : "I understand that this can disturb the system."}</span>
        </label>
      )}
      <div className="dialog-actions">
        {ask}
        {button({ label: processes.length === 1 ? "Keep it running" : "Keep them running", onclick: () => close() })}
        <button
          className="btn danger"
          type="button"
          disabled={risky.length > 0 && !agree}
          onClick={() => close({ processes: all, force: way === "force" })}
        >
          {icon("stop")}
          <span>
            {WAYS[way].verb} {subject}
          </span>
        </button>
      </div>
    </>
  );
}
