import type { CatalogRecord, ScanRecord, TargetRecord } from "../../api/contracts";
import { capture } from "./data";
import { CLEANUP_TOOL } from "./disk_cleanup_words";

// Each CLI process measures its targets in a thread pool. Keep the project walk together and let small batches report as they finish.
const PARALLEL_SCANS = 3;
const PATH_BATCH = 4;
const OUT_OF_TIME = 504;

export type Target = TargetRecord & Pick<ScanRecord, "paths" | "commands" | "details" | "message"> & {
  phase: "waiting" | "measuring" | "done" | "error";
  status: ScanRecord["status"] | "";
  bytes: number; sized: boolean; estimateKind: ScanRecord["estimate_kind"];
  problem: string; slow: boolean;
};
type Batch = { targets: Target[]; controller: AbortController };
type Waiter = { keys: string[]; resolve: () => void };
type Settings = { categories: Set<string>; searchRoots: string[] };
export type Scanner = ReturnType<typeof createCleanupScanner>;
export type Progress = ReturnType<Scanner["progress"]>;

function waiting(record: TargetRecord): Target {
  return { ...record, phase: "waiting", status: "", bytes: 0, sized: false, estimateKind: "exact",
    paths: [], commands: [], details: null, message: "", problem: "", slow: false };
}

export function createCleanupScanner(onChange: () => void) {
  const targets = new Map<string, Target>();
  const lastBytes = new Map<string, number>();
  const queue: Target[][] = [];
  const active = new Set<Batch>();
  const waiters: Waiter[] = [];
  let catalog: TargetRecord[] = [];
  let disk: { free: number; total: number } | null = null;
  let failure = "";
  let loading = true;
  let roots: string[] = [];
  let listing = new AbortController();
  let startedAt = 0;
  let finishedAt = 0;
  let measuredAt = 0;
  const current = (target: Target) => targets.get(target.key) === target;
  const isPending = (key: string) => {
    const phase = targets.get(key)?.phase;
    return phase === "waiting" || phase === "measuring";
  };
  function pending() {
    for (const key of targets.keys()) if (isPending(key)) return true;
    return false;
  }

  function pump() {
    if (listing.signal.aborted) return;
    while (active.size < PARALLEL_SCANS && queue.length) {
      const ready = queue.shift()!.filter(current);
      if (ready.length) void measure(ready);
    }
    if (!loading) {
      for (const waiter of waiters.splice(0)) {
        if (waiter.keys.some(isPending)) waiters.push(waiter);
        else waiter.resolve();
      }
      if (!pending() && startedAt && !finishedAt) {
        finishedAt = performance.now();
        measuredAt = Date.now();
      }
    }
    onChange();
  }

  async function measure(ready: Target[]) {
    const measuring = ready.map((target): Target => ({ ...target, phase: "measuring" }));
    const batch = { targets: measuring, controller: new AbortController() };
    active.add(batch);
    for (const target of measuring) targets.set(target.key, target);
    const searching = measuring.some(target => target.action_kind === "projects");
    try {
      const { json } = await capture<ScanRecord[]>([
        ...CLEANUP_TOOL, "--dry-run", "--json", ...measuring.flatMap(target => ["--target", target.key]),
        ...(searching ? roots.flatMap(root => ["--root", root]) : []),
      ], batch.controller.signal, true);
      if (!Array.isArray(json)) throw new Error("The scan answered in a form this page does not understand.");
      const records = new Map(json.map(record => [record.key, record]));
      for (const target of measuring.filter(current)) {
        const record = records.get(target.key);
        if (!record) {
          targets.set(target.key, { ...target, phase: "error", problem: "The scan did not report on this one." });
          continue;
        }
        const bytes = record.estimate_bytes ?? 0;
        lastBytes.set(target.key, bytes);
        targets.set(target.key, {
          ...target, ...record, phase: "done", status: record.status === "ready" && record.estimate_bytes === 0 ? "empty" : record.status,
          bytes, sized: record.estimate_bytes !== null, estimateKind: record.estimate_kind,
        });
      }
    } catch (error) {
      const problem = error instanceof Error ? error.message : String(error);
      const slow = error instanceof Error && "status" in error && error.status === OUT_OF_TIME;
      for (const target of measuring.filter(current)) targets.set(target.key, { ...target, phase: "error", problem, slow });
    } finally {
      active.delete(batch);
      pump();
    }
  }

  function enqueue(keys: string[]) {
    const selected = new Set(keys);
    const wanted = catalog.filter(record => selected.has(record.key) && targets.has(record.key)).map(waiting);
    if (wanted.length && (!pending() || finishedAt)) {
      startedAt = performance.now();
      finishedAt = 0;
    }
    for (const target of wanted) targets.set(target.key, target);
    for (const batch of active) if (!batch.targets.some(current)) batch.controller.abort();
    const projects = wanted.filter(target => target.action_kind === "projects");
    if (projects.length) queue.push(projects);
    const paths = wanted.filter(target => target.action_kind === "paths").sort((a, b) => (lastBytes.get(b.key) ?? 0) - (lastBytes.get(a.key) ?? 0));
    for (let i = 0; i < paths.length; i += PATH_BATCH) queue.push(paths.slice(i, i + PATH_BATCH));
    for (const command of wanted.filter(target => target.action_kind === "command")) queue.push([command]);
    pump();
  }

  async function readCatalog(signal: AbortSignal) {
    const { json } = await capture<CatalogRecord>([...CLEANUP_TOOL, "--list", "--json"], signal);
    if (!Array.isArray(json?.targets)) throw new Error("The list of places to clean could not be read.");
    disk = { free: json.free_bytes, total: json.total_bytes };
    return json.targets;
  }

  function adopt(categories: Set<string>) {
    for (const [key, target] of targets) if (!categories.has(target.category)) targets.delete(key);
    const added = catalog.filter(record => categories.has(record.category) && !targets.has(record.key));
    for (const record of added) targets.set(record.key, waiting(record));
    enqueue(added.map(record => record.key));
  }

  function stop() {
    listing.abort();
    for (const batch of active) batch.controller.abort();
    for (const waiter of waiters.splice(0)) waiter.resolve();
    queue.length = 0;
    targets.clear();
    catalog = [];
    loading = false;
  }

  async function start({ categories, searchRoots }: Settings) {
    stop();
    const controller = listing = new AbortController();
    roots = searchRoots;
    failure = "";
    loading = true;
    startedAt = performance.now();
    finishedAt = 0;
    onChange();
    try {
      const listed = await readCatalog(controller.signal);
      if (controller.signal.aborted) return;
      catalog = listed;
    } catch (error) {
      if (controller.signal.aborted) return;
      failure = error instanceof Error ? error.message : String(error);
    }
    loading = false;
    adopt(categories);
  }

  const projects = () => [...targets.values()].filter(target => target.action_kind === "projects");
  return {
    targets, start, stop,
    stopped: () => listing.signal.aborted,
    disk: () => disk,
    failure: () => failure,
    whenMeasured: (keys: string[]) => loading || keys.some(isPending) ? new Promise<void>(resolve => waiters.push({ keys, resolve })) : Promise.resolve(),
    refreshDisk: () => readCatalog(listing.signal).then(onChange),
    remeasure: enqueue,
    retry: (key: string) => enqueue(targets.get(key)?.action_kind === "projects" ? projects().filter(target => target.phase === "error").map(target => target.key) : [key]),
    setCategories: adopt,
    setRoots(searchRoots: string[]) {
      roots = searchRoots;
      enqueue(projects().map(target => target.key));
    },
    progress() {
      const all = [...targets.values()];
      return {
        loading, total: all.length, done: all.filter(target => target.phase === "done" || target.phase === "error").length, busy: loading || pending(),
        measuring: all.filter(target => target.phase === "measuring"), seconds: ((finishedAt || performance.now()) - startedAt) / 1000, measuredAt,
      };
    },
  };
}
