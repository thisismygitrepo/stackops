import type { JsonObject } from "../../api/contracts";
import type { Capture } from "./data";
import { icon, tildify } from "../../scripts/dom";
import { state } from "../../scripts/state";
import { Search } from "./controls";
import { useState, useMemo, memo } from "react";
import { copyChip, keyValue, notice, pill } from "./widgets";
import { humanize, plural, relativeTime } from "./words";

const COLUMN_LIMIT = 6;
const ROW_STEP = 60;
const FILTER_THRESHOLD = 8;
const STATUS_KEYS = new Set(["status", "state", "level", "verdict", "kind", "scope", "mode", "method", "category", "source", "harness", "backend"]);
const GOOD =
  /\b(ok|ready|clean|synced|in sync|configured|linked|up to date|running|active|recorded|installed|healthy|pass|passed|valid|yes|done|attached|completed)\b/i;
const BAD = /\b(error|failed|broken|conflict|invalid|missing|denied|dead|no)\b/i;
const WARN = /\b(not|attention|changed|differs?|behind|ahead|outdated|unknown|warning|stale|dirty|pending|detached)\b/i;
// Numbers that name something are written as they are; every other number gets thousands separators. Not exhaustive by choice: it goes by the key's last word.
const NAMING_KEYS = /(^|_)(port|pid|id|year)$/;

export const toneOf = (text: string) => (BAD.test(text) ? "bad" : WARN.test(text) ? "warn" : GOOD.test(text) ? "good" : "");
const isList = (value: unknown): value is unknown[] => Array.isArray(value);
const isRecord = (value: unknown): value is JsonObject => value !== null && typeof value === "object" && !isList(value);
const isScalar = (value: unknown) => value === null || typeof value !== "object";
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const compareCells = (left: unknown, right: unknown) =>
  typeof left === "number" && typeof right === "number" ? left - right : collator.compare(String(left ?? ""), String(right ?? ""));

function formatCell(key: string, value: unknown) {
  if (value === null || value === undefined || value === "") return <span className="dim">—</span>;
  if (typeof value === "boolean") return pill(value ? "Yes" : "No", value ? "good" : "");
  if (typeof value === "number") return <span className="num">{NAMING_KEYS.test(key) ? String(value) : value.toLocaleString()}</span>;
  if (isList(value))
    return value.length <= 4 && value.every(isScalar) ? (
      <span>{value.join(", ") || "—"}</span>
    ) : (
      <span className="dim">{plural(value.length, "item")}</span>
    );
  if (typeof value === "object") return <span className="dim">{plural(Object.keys(value).length, "field")}</span>;
  if (typeof value !== "string") return <span>{String(value)}</span>;
  if (STATUS_KEYS.has(key) && value.length < 40) return pill(value, toneOf(value));
  if (/^https?:\/\//.test(value))
    return (
      <a className="link" href={value} target="_blank" rel="noopener noreferrer">
        {value.replace(/^https?:\/\/(www\.)?/, "")}
      </a>
    );
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return <span title={value}>{relativeTime(value)}</span>;
  // A path copies on click. Without a clipboard (plain HTTP from another machine) it stays plain text, which can still be selected by hand.
  if (/^(\/|~\/|[A-Za-z]:\\)/.test(value))
    return navigator.clipboard ? (
      copyChip(value, tildify(value, state.boot.home))
    ) : (
      <code className="path" title={value}>
        {tildify(value, state.boot.home)}
      </code>
    );
  return <span title={value.length > 60 ? value : undefined}>{value}</span>;
}

export const dataTable = (rows: readonly JsonObject[]) => <Table rows={rows} />;

const Row = memo(function Row({ row, columns }: { row: JsonObject; columns: string[] }) {
  const [open, expand] = useState(false);
  return (
    <>
      <tr
        className={open ? "data-row open" : "data-row"}
        onClick={event => {
          if (!(event.target instanceof Element && event.target.closest("a, button"))) expand(!open);
        }}
      >
        {columns.map(key => (
          <td key={key}>{formatCell(key, row[key])}</td>
        ))}
        <td className="expander">
          <button type="button" aria-label="Show this row's details" aria-expanded={open} onClick={() => expand(!open)}>
            {icon("down", 14)}
          </button>
        </td>
      </tr>
      {open && (
        <tr className="detail-row">
          <td colSpan={columns.length + 1}>{renderValue(row, 1)}</td>
        </tr>
      )}
    </>
  );
});

function columnsFor(rows: readonly JsonObject[]) {
  const sample = rows.slice(0, 40);
  const keys = [...new Set(sample.flatMap(row => Object.keys(row)))];
  const scalarKeys = keys.filter(key => sample.some(row => isScalar(row[key]) && row[key] !== null && row[key] !== ""));
  return (scalarKeys.length ? scalarKeys : keys).slice(0, COLUMN_LIMIT);
}

function Table({ rows }: { rows: readonly JsonObject[] }) {
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(ROW_STEP);
  const [sort, setSort] = useState<{ key: string; descending: boolean }>();
  const columns = useMemo(() => columnsFor(rows), [rows]);
  const term = filter.trim().toLowerCase();
  const filtering = Boolean(term);
  const texts = useMemo(() => (filtering ? rows.map(row => JSON.stringify(Object.values(row)).toLowerCase()) : null), [filtering, rows]);
  const matches = useMemo(() => {
    const found = rows.map((_, i) => i).filter(i => !texts || texts[i].includes(term));
    if (sort) found.sort((a, b) => compareCells(rows[a][sort.key], rows[b][sort.key]) * (sort.descending ? -1 : 1));
    return found;
  }, [rows, sort, term, texts]);
  return (
    <div className="table-block">
      {rows.length > FILTER_THRESHOLD && (
        <div className="table-tools">
          <Search
            label={"Filter " + plural(rows.length, "row")}
            text={filter}
            change={value => {
              setFilter(value);
              setLimit(ROW_STEP);
            }}
          />
        </div>
      )}
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              {columns.map(key => (
                <th key={key} aria-sort={key !== sort?.key ? "none" : sort.descending ? "descending" : "ascending"}>
                  <button
                    type="button"
                    title="Sort by this column"
                    onClick={() => setSort(key !== sort?.key ? { key, descending: false } : sort.descending ? undefined : { key, descending: true })}
                  >
                    <span>{humanize(key)}</span>
                    {icon("down", 12)}
                  </button>
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {matches.slice(0, limit).map(index => (
              <Row key={index} row={rows[index]} columns={columns} />
            ))}
            {!matches.length && (
              <tr>
                <td className="dim" colSpan={columns.length + 1}>
                  Nothing matches that filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {matches.length > limit && (
        <button className="btn small ghost" type="button" onClick={() => setLimit(limit + ROW_STEP)}>
          Show {Math.min(ROW_STEP, matches.length - limit)} more of {matches.length}
        </button>
      )}
    </div>
  );
}

function Fold({ name, item, depth, open, size }: { name: string; item: unknown; depth: number; open: boolean; size: number }) {
  const [expanded, setExpanded] = useState(open);
  return (
    <details className="fold" open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
      <summary>
        {icon("chevron", 13)}
        <span>{humanize(name)}</span>
        <b>{size}</b>
      </summary>
      {expanded && renderValue(item, depth + 1)}
    </details>
  );
}

function renderValue(value: unknown, depth: number): React.ReactNode {
  if (isList(value)) {
    if (value.length === 0) return <p className="dim">Nothing here.</p>;
    if (value.every(isRecord)) return dataTable(value);
    return (
      <div className="chip-row">
        {value.map(item => (isScalar(item) ? pill(String(item)) : <code className="path">{JSON.stringify(item)}</code>))}
      </div>
    );
  }
  if (!isRecord(value)) return <p className="plain-value">{formatCell("", value)}</p>;
  const entries = Object.entries(value);
  const record = (entry: [string, unknown]): entry is [string, JsonObject] => isRecord(entry[1]);
  if (entries.length > 2 && entries.every(record)) return dataTable(entries.map(([name, item]) => ({ name, ...item })));
  const scalars = entries.filter(([, item]) => isScalar(item));
  const nested = entries.filter((entry): entry is [string, JsonObject | unknown[]] => {
    const item = entry[1];
    return isList(item) ? item.length > 0 : isRecord(item) && Object.keys(item).length > 0;
  });
  if (scalars.length === 0 && nested.length === 0) return <p className="dim">Nothing here.</p>;
  if (depth === 0 && scalars.length === 0 && nested.length === 1) return renderValue(nested[0][1], 0);
  return (
    <div className="value-block">
      {scalars.length > 0 && keyValue(scalars.map(([key, item]) => [humanize(key), formatCell(key, item)]))}
      {nested.map(([key, item]) => {
        const size = isList(item) ? item.length : Object.keys(item).length;
        const open = depth === 0 && nested.length <= 3 && size <= 80;
        return <Fold name={key} key={key} item={item} open={open} size={size} depth={depth} />;
      })}
    </div>
  );
}

export function renderResult(result: Capture) {
  if (result.json !== undefined) return <div className="result rise">{renderValue(result.json, 0)}</div>;
  if (result.text) return <pre className="output">{result.text}</pre>;
  return notice({ glyph: "check", tone: "good", title: "All done", body: result.notes || "There was nothing to show." });
}
