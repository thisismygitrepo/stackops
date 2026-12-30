import { useEffect, useSyncExternalStore } from "react";
import type { AssetsState, FileCheck, SettingsExample, SettingsFile, SettingsFiles, SetupState } from "../../../../api/contracts";
import { toast } from "../../../../scripts/dom";
import { on, request, state } from "../../../../scripts/state";
import type { AppContext } from "../../context";
import { markStale } from "../../data";
import { olderServer } from "../../server_restart";
import { API, idOf, type Check } from "./words";

export function reasonOf(error: unknown): string {
  if (error instanceof Error && "status" in error && error.status === 404) return olderServer();
  return error instanceof Error ? error.message : String(error);
}

export type Reading<T> = { value: T | null; failure: unknown; loading: boolean };
type Reader<T> = (progress: (value: T) => void, options: { fresh: boolean; previous: T | null; active: () => boolean }) => Promise<T>;

function createReading<T>(read: Reader<T>) {
  const watchers = new Set<() => void>();
  let reading: Reading<T> = { value: null, failure: null, loading: false };
  let stale = true;
  let ticket = 0;

  function publish(update: Partial<Reading<T>>) {
    reading = { ...reading, ...update };
    for (const notify of watchers) notify();
  }

  async function load(fresh: boolean) {
    stale = false;
    const mine = ++ticket;
    publish({ loading: true });
    try {
      const active = () => {
        if (mine !== ticket) return false;
        if (!watchers.size) stale = true;
        return !stale;
      };
      const value = await read((part) => {
        if (mine === ticket) publish({ value: part, failure: null });
      }, { fresh, previous: reading.value, active });
      if (mine === ticket) publish({ value, failure: null, loading: false });
    } catch (failure) {
      if (mine !== ticket) return;
      stale = true;
      if (reading.value) toast(`This could not be read again, so what is shown may be out of date. ${reasonOf(failure)}`);
      publish({ failure, loading: false });
    }
  }

  function expire() {
    stale = true;
    if (watchers.size) queueMicrotask(() => { if (stale && watchers.size) void load(false); });
  }
  on("data-stale", expire);
  on("workingDirectory", expire);

  return {
    get reading() { return reading; },
    sync: () => stale ? load(false) : undefined,
    reload: () => load(true),
    publish,
    subscribe(update: () => void) {
      watchers.add(update);
      return () => { watchers.delete(update); };
    },
  };
}

export function useReading<T>(source: ReturnType<typeof createReading<T>>): Reading<T> {
  const snapshot = useSyncExternalStore(source.subscribe, () => source.reading);
  useEffect(() => { void source.sync(); }, [source]);
  return snapshot;
}

type FileId = ReturnType<typeof idOf>;
export type ListedFile = SettingsFile & { id: FileId };
export type FileOverview = Omit<SettingsFiles, "files"> & { files: ListedFile[]; checks: Map<FileId, Check> };

async function askCheck({ kind, scope }: SettingsFile): Promise<Check> {
  const params = new URLSearchParams({ kind, scope, base: state.settings.workingDirectory });
  try {
    return await request<FileCheck>("GET", `${API}/files/check?${params}`);
  } catch (error) {
    return { kind, ok: null, problem: reasonOf(error) };
  }
}

const CHECK_CONCURRENCY = 3;

export const files = createReading<FileOverview>(async (progress, { fresh, previous, active }) => {
  const params = new URLSearchParams({ base: state.settings.workingDirectory });
  const listing = await request<SettingsFiles>("GET", `${API}/files?${params}`);
  const rows = listing.files.map((file) => ({ ...file, id: idOf(file) }));
  const before = new Map(previous?.files.map((file) => [file.id, file]));
  const checks = new Map<FileId, Check>();
  if (!fresh && previous) {
    for (const file of rows) {
      const old = before.get(file.id);
      const check = previous.checks.get(file.id);
      if (file.exists && old && old.path === file.path && old.size === file.size && old.modified_at === file.modified_at && check?.ok != null) {
        checks.set(file.id, check);
      }
    }
  }
  const snapshot = (): FileOverview => ({ ...listing, files: rows, checks: new Map(checks) });
  progress(snapshot());
  const pending = rows.filter((file) => file.exists && !checks.has(file.id)).values();
  async function checkNext() {
    for (const file of pending) {
      if (!active()) return;
      checks.set(file.id, await askCheck(file));
      progress(snapshot());
    }
  }
  await Promise.all(Array.from({ length: CHECK_CONCURRENCY }, checkNext));
  return snapshot();
});

export async function recheck(file: ListedFile): Promise<Check> {
  const { value } = files.reading;
  if (!value) throw new Error("The settings files have not been read.");
  const checks = new Map(value.checks);
  checks.delete(file.id);
  files.publish({ value: { ...value, checks } });
  const check = await askCheck(file);
  const current = files.reading.value;
  if (current?.files === value.files) {
    files.publish({ value: { ...current, checks: new Map(current.checks).set(file.id, check) } });
  }
  return check;
}

export function createFile({ kind, scope }: SettingsFile) {
  return request<SettingsFile>("POST", `${API}/files/create`, { kind, scope, base: state.settings.workingDirectory });
}

export const readExample = (kind: SettingsFile["kind"]) => request<SettingsExample>("GET", `${API}/files/example?${new URLSearchParams({ kind })}`);
export const setup = createReading<SetupState>(() => request<SetupState>("GET", `${API}/setup`));
export const assets = createReading<AssetsState>(() => request<AssetsState>("GET", `${API}/assets`));

type QuietRun = { title: string; emoji: string; runArguments: string[] };

export async function quietRun(activity: AppContext["activity"], { title, emoji, runArguments }: QuietRun): Promise<boolean> {
  const run = await activity.start({ title, emoji, arguments: runArguments, interactive: false, reveal: false });
  const outcome = await run.done;
  markStale();
  if (outcome.exit_code !== 0) {
    activity.reveal(run.id);
    return false;
  }
  void activity.remove(run.id);
  return true;
}
