import { Fragment } from "react";
import type { Column, RowItem, TableView } from "./model";
import { icon } from "../../../../../scripts/dom";
import { ProcessRow } from "./row";

// `biggestFirst` is the way a column sorts on its first click: the most CPU, the most memory, the newest.
export const COLUMNS: { id: Column; label: string; biggestFirst?: boolean }[] = [
  { id: "name", label: "Name" },
  { id: "pid", label: "ID" },
  { id: "user", label: "User" },
  { id: "cpu", label: "CPU", biggestFirst: true },
  { id: "memory", label: "Memory", biggestFirst: true },
  { id: "status", label: "Status" },
  { id: "started", label: "Started", biggestFirst: true },
  { id: "ports", label: "Ports" },
  { id: "command", label: "Command" },
];
const WIDTH = COLUMNS.length + 2;

export function ProcessTable({ view, rows, total, step }: { view: TableView; rows: RowItem[]; total: number; step: number }) {
  const candidates = rows.filter(item => !item.process.lock).map(item => item.process);
  const count = candidates.filter(item => view.picked.has(item.key)).length;
  return (
    <div className={view.tree() ? "procs-list tree" : "procs-list"}>
      <div className="procs-scroll">
        <table className="procs-table">
          <thead>
            <tr>
              <th className="procs-tick">
                <label>
                  <input
                    className="procs-check"
                    type="checkbox"
                    aria-label="Select every process shown"
                    title="Select every process shown"
                    checked={count > 0 && count === candidates.length}
                    disabled={!candidates.length}
                    ref={box => {
                      if (box) box.indeterminate = count > 0 && count < candidates.length;
                    }}
                    onChange={event => view.onPickMany(candidates, event.target.checked)}
                  />
                </label>
              </th>
              {COLUMNS.map(column => (
                <th
                  key={column.id}
                  className={"procs-col-" + column.id}
                  aria-sort={view.sort.column !== column.id ? "none" : view.sort.descending ? "descending" : "ascending"}
                >
                  <button type="button" title="Sort by this column" onClick={() => view.onSort(column.id, Boolean(column.biggestFirst))}>
                    <span>{column.label}</span>
                    {icon("down", 12)}
                  </button>
                </th>
              ))}
              <th className="procs-act" />
            </tr>
          </thead>
          <tbody>
            {rows.map(item => {
              const key = item.process.key;
              const record = view.noteOf(key);
              return (
                <Fragment key={key}>
                  <ProcessRow item={item} view={view} />
                  {record && (
                    <tr className="procs-note-row" data-key={key + "/note"}>
                      <td colSpan={WIDTH}>
                        <div className={"procs-note " + record.tone}>
                          {icon(record.tone === "good" ? "check" : "alert", 14)}
                          <span>{record.text}</span>
                          {record.action && (
                            <button className="btn small" type="button" data-part="act" onClick={record.action.run}>
                              <span>{record.action.label}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {total > rows.length && (
        <button className="btn small ghost procs-more" type="button" onClick={view.onMore}>
          Show {Math.min(step, total - rows.length).toLocaleString()} more of {total.toLocaleString()}
        </button>
      )}
    </div>
  );
}
