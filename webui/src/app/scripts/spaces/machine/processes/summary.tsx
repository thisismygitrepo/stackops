import { type ProcessNode, type ProcessModel, type ProcessFlag, FLAGS, topGroups } from "./model";
import { icon } from "../../../../../scripts/dom";
import { formatBytes } from "../../../words";
import { Trend } from "./trend";
import { cpuText, memoryText, processCount } from "./words";

const TOP_COUNT = 4;
export const TREND_LIMIT = 40;
// A few ended processes waiting to be collected are normal. This many is worth a sentence.
const ENDED_NOTICE = 20;
const LEVELS = { cpu: [70, 90], memory: [80, 92] };

function gauge(label: string, [warnAt, badAt]: number[], percent: number) {
  return (
    <div
      className="procs-gauge"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      data-level={percent >= badAt ? "bad" : percent >= warnAt ? "warn" : ""}
    >
      <i style={{ "--share": Math.min(percent, 100) / 100 } as React.CSSProperties} />
    </div>
  );
}

type Props = {
  model: ProcessModel;
  history: number[];
  onReveal(process: ProcessNode): void;
  onFilter(filters: { scope: "all"; flags: ProcessFlag[]; status: string }): void;
};
export function Summary({ model, history, onReveal, onFilter }: Props) {
  const { machine, processes } = model;
  function topList(field: "groupCpu" | "groupMemory", format: (value: number | null) => string, empty: string) {
    const groups = topGroups(model, field, TOP_COUNT);
    return (
      <ol className="procs-top">
        {groups.map(process => (
          <li key={process.key}>
            <button
              className="procs-top-row"
              type="button"
              onClick={() => onReveal(process)}
              title={
                process.groupSize
                  ? `${process.name} and the ${processCount(process.groupSize)} it started. Show them in the list.`
                  : `Show ${process.name} in the list.`
              }
            >
              <span className="procs-top-name">{process.name}</span>
              {process.groupSize > 0 && <b>{process.groupSize + 1}</b>}
              <span className="num">{format(process[field])}</span>
              <i className="procs-bar" style={{ "--share": process[field]! / groups[0][field]! } as React.CSSProperties} />
            </button>
          </li>
        ))}
        {!groups.length && <li className="procs-top-empty dim">{empty}</li>}
      </ol>
    );
  }
  const factLine = (glyph: string, onclick: () => void) => ({ glyph, onclick });
  const facts = [
    {
      ...factLine("bolt", () => onFilter({ scope: "all", flags: ["cpu"], status: "" })),
      count: (processes: ProcessNode[]) => processes.filter(FLAGS.cpu).length,
      words: "heavy on CPU",
    },
    {
      ...factLine("layers", () => onFilter({ scope: "all", flags: ["memory"], status: "" })),
      count: (processes: ProcessNode[]) => processes.filter(FLAGS.memory).length,
      words: "heavy on memory",
    },
    {
      ...factLine("plug", () => onFilter({ scope: "all", flags: ["ports"], status: "" })),
      count: (processes: ProcessNode[]) => processes.filter(FLAGS.ports).length,
      words: "listening on a port",
    },
    {
      ...factLine("clock", () => onFilter({ scope: "all", flags: [], status: "stopped" })),
      count: (processes: ProcessNode[]) => processes.filter(process => process.status === "stopped").length,
      words: "paused",
    },
    {
      ...factLine("check", () => onFilter({ scope: "all", flags: [], status: "zombie" })),
      count: (processes: ProcessNode[]) => processes.filter(process => process.status === "zombie").length,
      words: "ended, still listed",
    },
  ];
  const gone = processes.filter(process => process.status === "zombie");
  const starters = new Map<number, number>();
  for (const process of gone) starters.set(process.parent, (starters.get(process.parent) ?? 0) + 1);
  const [parentPid, started] = [...starters].sort((left, right) => right[1] - left[1])[0] ?? [0, 0];
  const endedParent = model.byPid.get(parentPid);
  const unread = processes.filter(process => process.memory === null && process.status !== "zombie").length;
  return (
    <div className="procs-cards">
      <section className="procs-card">
        <span className="overline">CPU</span>
        <div className="procs-headline">
          <strong className="procs-figure">{machine.cpu === null ? "—" : Math.round(machine.cpu) + "%"}</strong>
          <span className="procs-figure-note">{machine.cpu === null ? "Measuring" : "of " + machine.cores + " cores"}</span>
          <span className="spacer" />
          <Trend label="CPU in use" limit={TREND_LIMIT} values={history} />
        </div>
        {gauge("CPU in use", LEVELS.cpu, machine.cpu ?? 0)}
        <h3>Using the most</h3>
        {topList("groupCpu", cpuText, machine.cpu === null ? "The first figures take a moment." : "Nothing is working hard right now.")}
      </section>
      <section className="procs-card">
        <span className="overline">Memory</span>
        <div className="procs-headline">
          <strong className="procs-figure">{formatBytes(machine.memory_used)}</strong>
          <span className="procs-figure-note">of {formatBytes(machine.memory_total)} in use</span>
        </div>
        {gauge("Memory in use", LEVELS.memory, (machine.memory_used / machine.memory_total) * 100)}
        <h3>Using the most</h3>
        {topList("groupMemory", memoryText, "No memory figures can be read.")}
      </section>
      <section className="procs-card">
        <span className="overline">Processes</span>
        <div className="procs-headline">
          <strong className="procs-figure">{processes.length.toLocaleString()}</strong>
          <span className="procs-figure-note">{processes.filter(process => process.mine).length.toLocaleString()} yours</span>
        </div>
        <div className="procs-facts">
          {facts.map(fact => {
            const count = fact.count(processes);
            return (
              count > 0 && (
                <button key={fact.glyph} className="procs-fact" type="button" onClick={fact.onclick}>
                  {icon(fact.glyph, 15)}
                  <span>
                    {count.toLocaleString()} {fact.words}
                  </span>
                  {icon("arrow", 13)}
                </button>
              )
            );
          })}
        </div>
        {gone.length >= ENDED_NOTICE && (
          <p className="procs-aside">
            An ended process stays listed until the program that started it collects it. It uses no memory and no CPU.{" "}
            {endedParent && (
              <>
                <button className="link" type="button" onClick={() => onReveal(endedParent)}>
                  {endedParent.name}, ID {endedParent.pid},
                </button>
                <span> started {started === gone.length ? "all" : started.toLocaleString()} of them.</span>
              </>
            )}
          </p>
        )}
        {unread > 0 && (
          <p className="procs-aside">
            {unread === 1 ? "One process belongs" : unread.toLocaleString() + " processes belong"} to the system or another account.{" "}
            {unread === 1 ? "Its" : "Their"} CPU and memory cannot be read unless StackOps runs as an administrator.
          </p>
        )}
      </section>
    </div>
  );
}
