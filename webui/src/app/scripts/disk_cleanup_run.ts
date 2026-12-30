import { toast } from "../../scripts/dom";
import type { Activity } from "./activity";
import type { Scanner, Target } from "./disk_cleanup_scan";
import { isMeasured } from "./disk_cleanup_rows";
import { CLEANUP_TOOL } from "./disk_cleanup_words";

// Cleans exactly the chosen places as a visible task, then measures them again to say what was freed. `onPhase` gets the run every time it moves on.
export type CleanupRun = {
  phase: "cleaning" | "checking" | "done";
  id: string;
  keys: string[];
  freeBefore: number | null;
  freeAfter: number | null;
  freed: number;
  exitCode: number | null;
  finishedAt: number;
  items: { key: string; title: string; before: number | null; after: number | null }[];
};

export async function runCleanup({ activity, scanner, items, roots, onPhase }: {
  activity: Activity; scanner: Scanner; items: Target[]; roots: string[]; onPhase: (next: CleanupRun) => void;
}) {
  const keys = items.map((target) => target.key);
  const searched = items.some((target) => target.action_kind === "projects");
  const freeNow = () => scanner.refreshDisk().then(() => scanner.disk()?.free ?? null, () => null);
  const freeBefore = await freeNow();
  let task;
  try {
    task = await activity.start({
      title: "Free up disk space", emoji: "🧹", interactive: true, reveal: true,
      arguments: [...CLEANUP_TOOL, "--yes", ...keys.flatMap((key) => ["--target", key]), ...(searched ? roots.flatMap((root) => ["--root", root]) : [])],
    });
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error));
    return;
  }
  const run: CleanupRun = {
    phase: "cleaning", id: task.id, keys, freeBefore, freeAfter: null, freed: 0, exitCode: null, finishedAt: 0,
    items: items.map((target) => ({ key: target.key, title: target.title, before: isMeasured(target) && target.sized ? target.bytes : null, after: null })),
  };
  if (scanner.stopped()) return;
  onPhase(run);
  const outcome = await task.done;
  if (scanner.stopped()) return;
  const checking: CleanupRun = { ...run, phase: "checking", exitCode: outcome.exit_code, finishedAt: outcome.finished_at ?? Date.now() / 1000 };
  onPhase(checking);
  scanner.remeasure(keys);
  const [, freeAfter] = await Promise.all([scanner.whenMeasured(keys), freeNow()]);
  if (scanner.stopped()) return;
  const checked = run.items.map(item => {
    const target = scanner.targets.get(item.key);
    const after = target?.phase !== "done" ? null : target.status === "empty" ? 0 : target.status === "ready" && target.sized ? target.bytes : null;
    return { ...item, after };
  });
  const freed = checked.reduce((sum, item) => sum + (item.before !== null && item.after !== null ? Math.max(item.before - item.after, 0) : 0), 0);
  onPhase({ ...checking, phase: "done", items: checked, freeAfter, freed });
}
