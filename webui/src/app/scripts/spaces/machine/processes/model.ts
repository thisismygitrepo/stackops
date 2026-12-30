import type * as Wire from "../../../../../api/contracts";
import { type givenFilters, HEAVY_CPU, HEAVY_MEMORY, statusOf } from "./words";
import type { noteFor } from "./outcome";

export interface ProcessNode extends Wire.ProcessRow {
  key: string;
  children: ProcessNode[];
  parentRef: ProcessNode | null;
  lock: "ended" | "foreign" | "";
  text: string;
  groupCpu: number | null;
  groupMemory: number | null;
  groupSize: number;
}
export type ProcessModel = ReturnType<typeof buildModel>;
export type RowItem = ReturnType<typeof listRows>["rows"][number];
export type ProcessFlag = "cpu" | "memory" | "ports" | "apps";
export type Column = "name" | "pid" | "user" | "cpu" | "memory" | "status" | "started" | "ports" | "command";
export type Sort = { column: Column; descending: boolean };
export type StopChoice = { processes: ProcessNode[]; force: boolean };
export type StopEntry = Pick<Wire.StopResult, "pid" | "outcome" | "error"> & Pick<ProcessNode, "key" | "name">;
export interface ProcessFilters {
  term: string;
  scope: "mine" | "all";
  flags: Set<ProcessFlag>;
  status: string;
  given: ReturnType<typeof givenFilters>;
}
export interface ProcessPage {
  model(): ProcessModel;
  scale(): { cpu: number; memory: number };
  watch(listener: () => void): () => void;
  stop(processes: ProcessNode[], force: boolean): void;
  reveal(key: string): void;
}
export interface TableView {
  picked: Set<string>;
  sort: Sort;
  tree(): boolean;
  scale: ProcessPage["scale"];
  now(): number;
  noteOf(key: string): ReturnType<typeof noteFor>;
  onPick(process: ProcessNode, on: boolean): void;
  onPickMany(processes: ProcessNode[], on: boolean): void;
  onOpen(process: ProcessNode): void;
  onStop(process: ProcessNode): void;
  onSort(column: Column, biggestFirst: boolean): void;
  onMore(): void;
  onTwist(process: ProcessNode): void;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

// A process is named by its ID together with its start time: an ID is handed out again once its process has gone.
export const keyOf = (process: Wire.StopTarget) => `${process.pid}:${process.started}`;

export const FLAGS: Record<ProcessFlag, (process: Wire.ProcessRow) => boolean> = {
  cpu: process => (process.cpu ?? 0) >= HEAVY_CPU,
  memory: process => (process.memory ?? 0) >= HEAVY_MEMORY,
  ports: process => process.ports.length > 0,
  apps: process => process.role !== "system",
};

function addUp(process: ProcessNode) {
  let cpu = process.cpu;
  let memory = process.memory;
  let size = 0;
  for (const child of process.children) {
    addUp(child);
    if (child.groupCpu !== null) cpu = (cpu ?? 0) + child.groupCpu;
    if (child.groupMemory !== null) memory = (memory ?? 0) + child.groupMemory;
    size += 1 + child.groupSize;
  }
  process.groupCpu = cpu;
  process.groupMemory = memory;
  process.groupSize = size;
}

// One reading of the machine, with what the page works out from it: each process's place under the one that started it, the totals of each
// such group, and why a process cannot be stopped from here (`lock`).
export function buildModel(snapshot: Wire.ProcessSnapshot) {
  const processes = snapshot.processes.map(
    (row): ProcessNode => ({
      ...row,
      key: keyOf(row),
      children: [],
      parentRef: null,
      groupCpu: row.cpu,
      groupMemory: row.memory,
      groupSize: 0,
      lock: row.status === "zombie" ? "ended" : row.mine || snapshot.privileged ? "" : "foreign",
      text: `${row.name} ${row.command} ${row.pid} ${row.user} ${row.ports.join(" ")}`.toLowerCase(),
    }),
  );
  const byPid = new Map(processes.map(process => [process.pid, process]));
  const roots = [];
  for (const process of processes) {
    // What the system's first process started sits at the top level. Nearly everything hangs off that one, and a single tree of the whole machine says nothing.
    const parent = process.parent > 1 && process.parent !== process.pid ? byPid.get(process.parent) : undefined;
    if (!parent) roots.push(process);
    else {
      process.parentRef = parent;
      parent.children.push(process);
    }
  }
  // An ID can be handed out again while the list is being read, which can leave two processes each naming the other as its starter.
  // Nothing reaches such a ring from the top level, so it is cut at one of its processes, which then stands at the top level itself.
  const reached = new Set<ProcessNode>();
  const reach = (process: ProcessNode) => {
    reached.add(process);
    process.children.forEach(reach);
  };
  roots.forEach(reach);
  for (const process of processes) {
    if (reached.has(process)) continue;
    if (process.parentRef) process.parentRef.children = process.parentRef.children.filter(child => child !== process);
    process.parentRef = null;
    roots.push(process);
    reach(process);
  }
  roots.forEach(addUp);
  return { ...snapshot, processes, roots, byPid, byKey: new Map(processes.map(process => [process.key, process])) };
}

export const isNarrowed = (filters: ProcessFilters) =>
  filters.term !== "" || filters.flags.size > 0 || filters.status !== "" || filters.given.length > 0;

export function matcher(filters: ProcessFilters) {
  const flags = [...filters.flags].map(flag => FLAGS[flag]);
  const words = filters.term.toLowerCase().split(/\s+/).filter(Boolean);
  return (process: ProcessNode) =>
    (filters.scope === "all" || process.mine) &&
    words.every(word => process.text.includes(word)) &&
    flags.every(test => test(process)) &&
    (filters.status === "" || process.status === filters.status) &&
    filters.given.every(condition => condition.test(process));
}

const READERS: Record<Column, (process: ProcessNode) => string | number | null> = {
  name: process => process.name,
  pid: process => process.pid,
  user: process => process.user,
  cpu: process => process.cpu,
  memory: process => process.memory,
  status: process => statusOf(process.status).label,
  started: process => process.started,
  ports: process => process.ports[0] ?? null,
  command: process => process.command || null,
};

// A process with nothing to compare goes last whichever way the column is sorted, and equal ones keep the order of their IDs, so rows do not
// change places from one reading to the next for no reason. `grouped` compares a process together with everything it started.
export function comparer({ column, descending }: Sort, grouped: boolean) {
  const read =
    grouped && column === "cpu"
      ? (process: ProcessNode) => process.groupCpu
      : grouped && column === "memory"
        ? (process: ProcessNode) => process.groupMemory
        : READERS[column];
  return (left: ProcessNode, right: ProcessNode) => {
    const [first, second] = [read(left), read(right)];
    if (first === null || second === null) return first === second ? left.pid - right.pid : first === null ? 1 : -1;
    const order = typeof first === "number" && typeof second === "number" ? first - second : collator.compare(String(first), String(second));
    return (descending ? -order : order) || left.pid - right.pid;
  };
}

export function listRows(model: ProcessModel, filters: ProcessFilters, sort: Sort) {
  const rows = model.processes
    .filter(matcher(filters))
    .sort(comparer(sort, false))
    .map(process => ({ process, depth: 0, inside: 0, expanded: false, context: false }));
  return { rows, matched: rows.length };
}

// Each process under the one that started it. A process that does not fit the filters is kept, dimmed, when something under it does.
// While the list is narrowed every branch that leads to a match is open unless the person closed it; otherwise a branch is open when they opened it.
export function treeRows(model: ProcessModel, filters: ProcessFilters, sort: Sort, open: Set<string>, closed: Set<string>) {
  const fits = matcher(filters);
  const matched = new Set(model.processes.filter(fits));
  const kept = new Set<ProcessNode>();
  const keep = (process: ProcessNode): boolean => {
    let visible = matched.has(process);
    for (const child of process.children) if (keep(child)) visible = true;
    if (visible) kept.add(process);
    return visible;
  };
  model.roots.forEach(keep);
  const compare = comparer(sort, true);
  const openAll = isNarrowed(filters);
  const rows: RowItem[] = [];
  const walk = (process: ProcessNode, depth: number) => {
    const inside = process.children.filter(child => kept.has(child)).sort(compare);
    const expanded = inside.length > 0 && (openAll ? !closed.has(process.key) : open.has(process.key));
    rows.push({ process, depth, inside: inside.length, expanded, context: !matched.has(process) });
    if (expanded) for (const child of inside) walk(child, depth + 1);
  };
  for (const root of model.roots.filter(process => kept.has(process)).sort(compare)) walk(root, 0);
  return { rows, matched: matched.size };
}

// The groups that use the most of one thing right now: a process together with everything it started, largest first.
export function topGroups(model: ProcessModel, field: "groupCpu" | "groupMemory", count: number) {
  return model.roots
    .filter(process => (process[field] ?? 0) > 0)
    .sort((left, right) => right[field]! - left[field]!)
    .slice(0, count);
}

export function descendants(process: ProcessNode): ProcessNode[] {
  return process.children.flatMap(child => [child, ...descendants(child)]);
}

export function ancestors(process: ProcessNode) {
  const chain = [];
  for (let current = process.parentRef; current; current = current.parentRef) chain.unshift(current);
  return chain;
}

// How many processes each quick filter and each state would leave, counted within the chosen owner only.
export function tally(model: ProcessModel, scope: ProcessFilters["scope"]) {
  let mine = 0;
  const flags: Record<ProcessFlag, number> = { cpu: 0, memory: 0, ports: 0, apps: 0 };
  const statuses = new Map<string, number>();
  for (const process of model.processes) {
    if (process.mine) mine++;
    else if (scope === "mine") continue;
    statuses.set(process.status, (statuses.get(process.status) ?? 0) + 1);
    if (FLAGS.cpu(process)) flags.cpu++;
    if (FLAGS.memory(process)) flags.memory++;
    if (FLAGS.ports(process)) flags.ports++;
    if (FLAGS.apps(process)) flags.apps++;
  }
  return {
    mine,
    all: model.processes.length,
    flags,
    statuses: [...statuses].sort(([left], [right]) => collator.compare(statusOf(left).label, statusOf(right).label)),
  };
}
