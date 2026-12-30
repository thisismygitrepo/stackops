import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useVisibleInterval } from "../../../hooks";
import { toggled } from "../../read";
import {
  type ProcessNode,
  type ProcessModel,
  type ProcessFilters,
  type Sort,
  type ProcessPage,
  ancestors,
  buildModel,
  isNarrowed,
  listRows,
  tally,
  treeRows,
} from "./model";
import type { AppContext, Preset } from "../../../context";
import { toast } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { recall, remember } from "../../../memory";
import { replay } from "../../../motion";
import { button, notice, skeleton } from "../../../widgets";
import { readProcesses } from "./api";
import { confirmStop } from "./confirm";
import { openDetail } from "./detail";
import { Head } from "./head";
import { Outcome, Tray, follow, noteFor, type Report } from "./outcome";
import { Problem } from "./problem";
import { carryOut } from "./stopping";
import { Summary, TREND_LIMIT } from "./summary";
import { COLUMNS, ProcessTable } from "./table";
import { Toolbar } from "./toolbar";
import { REFRESH_MILLISECONDS, TOOL_PATH, givenFilters } from "./words";

const MEMORY_ID = "machine processes";
const ROW_STEP = 100;
// The first reading has no CPU figures: they are what a process did since the reading before. So a second one follows this soon.
const SECOND_READING_MILLISECONDS = 1200;
const HEARTBEAT_MILLISECONDS = 500;
// A reading costs the server more the more processes there are. The next one waits this many times as long as the last one took, so
// following the machine never takes more than a few percent of one processor core, and at most this long.
const REST_FACTOR = 25;
const SLOWEST_MILLISECONDS = 12000;

// Processes: every process on arrival, read again every few seconds, narrowed and sorted in the page, and stopped behind a confirmation.
export function Processes({ context: { activity, tools }, preset }: { context: AppContext; preset?: Preset }) {
  const kept = useMemo(() => recall(MEMORY_ID), []);
  const [filters, setFilters] = useState<ProcessFilters>(() => ({
    scope: kept.get("scope") === "mine" ? "mine" : "all",
    term: "",
    flags: new Set(),
    status: "",
    given: [],
  }));
  const [sort, setSort] = useState<Sort>(() => ({
    column: COLUMNS.find(column => column.id === kept.get("column"))?.id ?? "memory",
    descending: kept.get("descending") !== "no",
  }));
  const [mode, setMode] = useState<"tree" | "list">(() => (kept.get("mode") === "tree" ? "tree" : "list"));
  const [open, setOpen] = useState(new Set<string>());
  const [closed, setClosed] = useState(new Set<string>());
  const [picked, setPicked] = useState(new Set<string>());
  const [limit, setLimit] = useState(ROW_STEP);
  const [paused, setPaused] = useState(false);
  const [loading, setLoading] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [ended, setEnded] = useState(false);
  const [failure, setFailure] = useState<Error | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [model, setModel] = useState<ProcessModel>();
  const [history, setHistory] = useState<number[]>([]);
  const [flash, setFlash] = useState("");
  const host = useRef<HTMLDivElement>(null);
  const watchers = useRef(new Set<() => void>());
  const timing = useRef({ asked: 0, every: REFRESH_MILLISECONDS, last: 0 });
  const pending = useRef<AbortController | null>(null);
  const active = useRef(false);

  useEffect(() => {
    remember(
      MEMORY_ID,
      new Map([
        ["scope", filters.scope],
        ["mode", mode],
        ["column", sort.column],
        ["descending", sort.descending ? "yes" : "no"],
      ]),
    );
  }, [filters.scope, mode, sort]);
  function change(delta: Partial<ProcessFilters>) {
    setFilters(previous => ({ ...previous, ...delta }));
    setLimit(ROW_STEP);
    setClosed(new Set());
  }
  function reset() {
    change({ term: "", status: "", given: [], flags: new Set() });
  }
  useEffect(() => {
    if (!preset) return;
    const given = givenFilters(preset);
    if (given.length)
      change({
        scope: "all",
        term: "",
        flags: new Set(),
        status: given.some(item => item.name === "status") ? String(preset.status).trim() : "",
        given: given.filter(item => item.name !== "status"),
      });
  }, [preset]);

  async function load(fresh: boolean) {
    if (!active.current || ended || (pending.current && !fresh)) return;
    pending.current?.abort();
    const { signal } = (pending.current = new AbortController());
    const clock = timing.current;
    clock.asked = Date.now();
    setLoading(true);
    try {
      const snapshot = await readProcesses(fresh, signal);
      if (signal.aborted) return;
      const next = buildModel(snapshot);
      setModel(next);
      setFailure(null);
      setPicked(previous => new Set([...previous].filter(key => next.byKey.get(key)?.lock === "")));
      setReport(previous => follow(previous, next));
      const value = next.machine.cpu;
      if (value !== null && clock.last !== next.taken_at) setHistory(previous => [...previous.slice(1 - TREND_LIMIT), value]);
      clock.last = next.taken_at;
      clock.every = value === null ? SECOND_READING_MILLISECONDS : Math.min(SLOWEST_MILLISECONDS, Math.max(REFRESH_MILLISECONDS, (Date.now() - clock.asked) * REST_FACTOR));
    } catch (error) {
      if (!signal.aborted) setFailure(error instanceof Error ? error : new Error(String(error)));
    } finally {
      if (!signal.aborted) {
        pending.current = null;
        setLoading(false);
      }
    }
  }
  useEffect(() => {
    active.current = true;
    void load(false);
    return () => {
      active.current = false;
      pending.current?.abort();
      pending.current = null;
    };
  }, []);
  useVisibleInterval(
    () => {
      if (Date.now() - timing.current.asked >= timing.current.every) void load(false);
    },
    paused || ended ? null : HEARTBEAT_MILLISECONDS,
  );

  const scales = useMemo(() => {
    let cpu = 100,
      memory = 1;
    const tree = mode === "tree";
    if (model)
      for (const process of tree ? model.roots : model.processes) {
        cpu = Math.max(cpu, (tree ? process.groupCpu : process.cpu) ?? 0);
        memory = Math.max(memory, (tree ? process.groupMemory : process.memory) ?? 0);
      }
    return { cpu, memory };
  }, [model, mode]);
  const result = useMemo(
    () => (!model ? null : mode === "tree" ? treeRows(model, filters, sort, open, closed) : listRows(model, filters, sort)),
    [model, mode, filters, sort, open, closed],
  );
  function pick(items: ProcessNode[], on: boolean) {
    setPicked(previous => {
      const next = new Set(previous);
      for (const item of items)
        if (on && !item.lock) next.add(item.key);
        else next.delete(item.key);
      return next;
    });
  }
  function reveal(key: string) {
    const process = model?.byKey.get(key);
    if (!process) return toast("That process has ended.", "info");
    change({ scope: process.mine ? filters.scope : "all", term: "", status: "", flags: new Set(), given: [] });
    setMode("tree");
    setOpen(new Set([...open, ...ancestors(process).map(item => item.key), process.key]));
    setFlash(key);
  }
  useLayoutEffect(() => {
    if (!flash || !result) return;
    const index = result.rows.findIndex(item => item.process.key === flash);
    if (index >= limit) {
      setLimit(index + ROW_STEP);
      return;
    }
    const line = host.current?.querySelector<HTMLElement>(`tr[data-key="${CSS.escape(flash)}"]`);
    if (line) {
      line.scrollIntoView({ block: "center", behavior: "smooth" });
      replay(line, "procs-flash");
    }
    setFlash("");
  }, [flash, result, limit]);

  async function stop(processes: ProcessNode[], force: boolean) {
    if (stopping || ended || !processes.length) return;
    const ask = agentButton(
      activity,
      {
        title: "Stop processes",
        commands: [TOOL_PATH],
        notes: [`About to be stopped${force ? " by force" : ""}: ${processes.map(item => `${item.name} (process ID ${item.pid})`).join(", ")}.`],
        ideas: ["Is it safe to stop these?"],
      },
      { small: true },
    );
    const answer = await confirmStop({ processes, force, ask });
    if (!answer) return;

    setStopping(true);
    try {
      const done = await carryOut(answer);
      if (!active.current) return;
      setPicked(previous => {
        const next = new Set(previous);
        for (const entry of done.entries) if (entry.outcome !== "still_running") next.delete(entry.key);
        return next;
      });
      if (done.entries.length) setReport({ force: answer.force, at: Date.now() / 1000, entries: done.entries.map(entry => ({ ...entry, late: false })) });
      setEnded(done.ended);
      if (done.ended) {
        pending.current?.abort();
        setLoading(false);
      } else await load(true);
      host.current?.querySelector(".procs-outcome-holder")?.scrollIntoView({ block: "center", behavior: "smooth" });
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    } finally {
      setStopping(false);
    }
  }

  const live = useRef({ model, scales, reveal, stop });
  useLayoutEffect(() => {
    live.current = { model, scales, reveal, stop };
  });
  useLayoutEffect(() => {
    for (const listener of watchers.current) listener();
  }, [model]);
  const page = useMemo<ProcessPage>(
    () => ({
      model: () => live.current.model!,
      scale: () => live.current.scales,
      watch(listener) {
        watchers.current.add(listener);
        return () => {
          watchers.current.delete(listener);
        };
      },
      stop: (items, force) => live.current.stop(items, force),
      reveal: key => live.current.reveal(key),
    }),
    [],
  );
  const byKeys = (keys: Iterable<string>) => [...keys].map(key => model?.byKey.get(key)).filter(item => item !== undefined);
  const force = (keys: string[]) => stop(byKeys(keys), true);
  const summary = useMemo(
    () =>
      model && (
        <Summary
          model={model}
          history={history}
          onReveal={item => page.reveal(item.key)}
          onFilter={({ flags, ...rest }) => {
            change({ ...rest, flags: new Set(flags), term: "", given: [] });
            host.current?.querySelector(".procs-tools")?.scrollIntoView({ block: "start", behavior: "smooth" });
          }}
        />
      ),
    [model, history, page],
  );
  const counts = useMemo(() => model && tally(model, filters.scope), [model, filters.scope]);
  const table = useMemo(() => {
    if (!model || !result?.rows.length) return null;
    const notes = new Map(
      report?.entries.map(entry => [
        entry.key,
        noteFor(entry, report, keys =>
          page.stop(
            keys.map(key => model.byKey.get(key)).filter(item => item !== undefined),
            true,
          ),
        ),
      ]),
    );
    return (
      <ProcessTable
        rows={result.rows.slice(0, limit)}
        total={result.rows.length}
        step={ROW_STEP}
        view={{
          picked,
          sort,
          tree: () => mode === "tree",
          scale: () => scales,
          now: () => model.taken_at,
          noteOf: key => notes.get(key) ?? null,
          onPick: (item, on) => pick([item], on),
          onPickMany: pick,
          onOpen: process => openDetail({ activity, process, page }),
          onStop: item => page.stop([item], false),
          onMore: () => setLimit(current => current + ROW_STEP),
          onTwist: item => (isNarrowed(filters) ? setClosed(toggled(closed, item.key)) : setOpen(toggled(open, item.key))),
          onSort: (column, biggest) => {
            setSort({ column, descending: column === sort.column ? !sort.descending : biggest });
            change({});
          },
        }}
      />
    );
  }, [model, result, limit, picked, sort, mode, scales, report, filters, open, closed, page, activity]);
  return (
    <div ref={host} className="procs">
      <Head
        activity={activity}
        tools={tools}
        paused={paused}
        failing={!!failure}
        ended={ended}
        loading={loading}
        readAt={model?.taken_at ?? 0}
        onRefresh={() => load(true)}
        onToggle={() => {
          setPaused(!paused);
          if (paused) void load(true);
        }}
      />
      <Problem tools={tools} onRetry={() => load(true)} listed={!!model} failure={failure} ended={ended} />
      {!model && !failure && <div className="procs-waiting">{skeleton(8, "row")}</div>}
      {model && result && (
        <>
          {summary}
          <div className="procs-outcome-holder">{report && <Outcome report={report} onForce={force} clear={() => setReport(null)} />}</div>
          <Toolbar
            filters={filters}
            mode={mode}
            counts={counts!}
            matched={result.matched}
            change={change}
            reset={reset}
            setMode={value => {
              setMode(value);
              change({});
            }}
          />
          {result.rows.length ? (
            table
          ) : (
            <div className="procs-empty">
              {notice({
                glyph: "search",
                title: "Nothing matches",
                body: "No process fits these filters.",
                action: button({ label: "Clear filters", small: true, onclick: reset }),
              })}
            </div>
          )}
          <Tray processes={byKeys(picked)} busy={stopping} onClear={() => setPicked(new Set())} onStop={force => stop(byKeys(picked), force)} />
        </>
      )}
    </div>
  );
}
