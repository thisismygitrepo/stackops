import { useRead } from "./use_read";
import { useEffect, useEffectEvent, useCallback } from "react";
import { on } from "../../scripts/state";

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
