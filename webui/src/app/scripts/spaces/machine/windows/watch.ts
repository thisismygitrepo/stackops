import { useCallback, useEffect, useRef, useMemo } from "react";
import { asError } from "../../../../../scripts/state";
import { windowsApi } from "./api";
import type { WindowResult } from "./model";
import { POLL_MILLISECONDS } from "./words";

export function useWindowWatch(answer: (result: WindowResult | Error) => void, settled: boolean) {
  const current = useRef<AbortController | null>(null);
  const timer = useRef<number>(0);
  const active = useRef(false);
  const load = useCallback(async () => {
    if (!active.current) return;
    current.current?.abort();
    const { signal } = (current.current = new AbortController());
    const payload = await windowsApi.list(signal).catch(asError);
    if (signal.aborted) return;
    answer(payload);
    return payload;
  }, [answer]);

  const schedule = useCallback(
    function schedule(delay: number) {
      clearTimeout(timer.current);
      if (!active.current || document.hidden || settled) return;
      timer.current = window.setTimeout(async () => {
        if (await load()) schedule(POLL_MILLISECONDS);
      }, delay);
    },
    [settled, load],
  );
  const resume = useCallback(async () => {
    clearTimeout(timer.current);
    const result = await load();
    if (result) schedule(POLL_MILLISECONDS);
    return result;
  }, [load, schedule]);

  useEffect(() => {
    active.current = true;
    if (!settled) void resume();
    const changed = () => {
      if (document.hidden) clearTimeout(timer.current);
      else if (!settled) void resume();
    };
    document.addEventListener("visibilitychange", changed);
    return () => {
      active.current = false;
      current.current?.abort();
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", changed);
    };
  }, [resume, settled]);
  return useMemo(() => ({ load, schedule, resume }), [load, schedule, resume]);
}
