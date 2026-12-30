import type { RowItem, TableView } from "./model";
import { icon } from "../../../../../scripts/dom";
import { HEAVY_CPU, HEAVY_MEMORY, LOCKS, ROLES, ageText, cpuText, memoryText, processCount, startedText, statusOf } from "./words";

const PORT_LIMIT = 2;
const UNREAD = "Only its owner or an administrator can read this.";

function measure(value: number | null, scale: number, heavyFrom: number, format: (value: number | null) => string) {
  return (
    <td className={(value ?? 0) >= heavyFrom ? "procs-measure heavy" : "procs-measure"} title={value === null ? UNREAD : ""}>
      <span className="num">{format(value)}</span>
      {value !== null && <i className="procs-bar" style={{ "--share": Math.min(value / scale, 1) } as React.CSSProperties} />}
    </td>
  );
}

export function ProcessRow({ item, view }: { item: RowItem; view: TableView }) {
  const { process } = item;
  const grouped = item.inside > 0 && !item.expanded;
  const scale = view.scale();
  const marked = ROLES[process.role];
  const status = statusOf(process.status);
  const lock = LOCKS[process.lock] ?? "";
  const picked = view.picked.has(process.key);
  const classes = ["procs-row", item.context && "context", process.lock === "ended" && "ended", picked && "picked"];
  return (
    <tr
      className={classes.filter(Boolean).join(" ")}
      data-key={process.key}
      style={{ "--depth": item.depth } as React.CSSProperties}
      onClick={event => {
        if (event.target instanceof Element && !event.target.closest("button,input,label")) view.onOpen(process);
      }}
    >
      <td className="procs-tick">
        <label>
          <input
            className="procs-check"
            type="checkbox"
            data-part="check"
            checked={picked}
            disabled={!!lock}
            title={lock || "Select it"}
            aria-label={`Select ${process.name}, ID ${process.pid}`}
            onChange={event => view.onPick(process, event.target.checked)}
          />
        </label>
      </td>
      <td className="procs-name">
        <div className="procs-name-line">
          {view.tree() && (
            <button
              className={item.inside ? "procs-twist" : "procs-twist leaf"}
              type="button"
              data-part="twist"
              disabled={!item.inside}
              aria-expanded={item.expanded}
              aria-label={`${item.expanded ? "Hide" : "Show"} what ${process.name} started`}
              onClick={() => view.onTwist(process)}
            >
              {icon("chevron", 13)}
            </button>
          )}
          <button
            className="procs-open"
            type="button"
            data-part="open"
            title="Show everything about this process"
            onClick={() => view.onOpen(process)}
          >
            {process.name}
          </button>
          {grouped && (
            <b
              className="procs-size"
              title={`${process.name} and the ${processCount(process.groupSize)} it started. The CPU and memory on this line are for all of them.`}
            >
              {process.groupSize + 1}
            </b>
          )}
          {marked && (
            <span className={"pill procs-role " + marked.tone} title={marked.warning}>
              {marked.label}
            </span>
          )}
        </div>
      </td>
      <td className="procs-id num">{process.pid}</td>
      <td className="procs-user">{process.user}</td>
      {measure(grouped ? process.groupCpu : process.cpu, scale.cpu, HEAVY_CPU, cpuText)}
      {measure(grouped ? process.groupMemory : process.memory, scale.memory, HEAVY_MEMORY, memoryText)}
      <td className="procs-status">
        <span className="procs-state" data-tone={status.tone} title={status.hint}>
          <i />
          <span>{status.label}</span>
        </span>
      </td>
      <td className="procs-started" title={startedText(process.started)}>
        {ageText(process.started, view.now())}
      </td>
      <td className="procs-ports" title={process.ports.length ? "Listening on " + process.ports.join(", ") : ""}>
        {process.ports.slice(0, PORT_LIMIT).map(port => (
          <span key={port} className="procs-port">
            {port}
          </span>
        ))}
        {process.ports.length > PORT_LIMIT && <small className="dim">+{process.ports.length - PORT_LIMIT}</small>}
      </td>
      <td className="procs-command">
        <code>{process.command}</code>
      </td>
      <td className="procs-act">
        <button
          className="icon-btn danger"
          type="button"
          data-part="stop"
          disabled={!!lock}
          title={lock || "Stop " + process.name}
          aria-label={`Stop ${process.name}, ID ${process.pid}`}
          onClick={() => view.onStop(process)}
        >
          {icon("stop", 14)}
        </button>
      </td>
    </tr>
  );
}
