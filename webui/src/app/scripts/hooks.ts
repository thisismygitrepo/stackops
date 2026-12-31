import { useRead } from "./use_read";
import { useEffect, useEffectEvent, useCallback, useSyncExternalStore } from "react";
import { on } from "../../scripts/state";
import type { Activity } from "./activity";

// Whether a task these words start is still running, kept up to date: what a button that starts one shows as busy.
export function useRunning(activity: Activity, words: readonly string[]) {
  const key = words.join("\n");
  return useSyncExternalStore(activity.subscribe, () => Boolean(activity.running(key.split("\n"))));
}

export function useStale(callback: () => void) {
  const refresh = useEffectEvent(callback);
  useEffect(() => on("data-stale", refresh), []);
}

export function useVisibleInterval(callback: () => void, delay: number | null) {
  const run = useEffectEvent(callback);
  useEffect(() => {
    if (delay === null) return;
    let timer: number | undefined;
    function update() {
      window.clearInterval(timer);
      if (!document.hidden && delay !== null) timer = window.setInterval(run, delay);
    }
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [delay]);
}

export function useResource<T>(read: (signal: AbortSignal) => Promise<T>) {
  const { load, data, error, loading } = useRead(read);
  const reload = useCallback(() => load(false, "keep"), [load]);
  return { value: data, error: error?.message ?? "", loading, reload };
}
