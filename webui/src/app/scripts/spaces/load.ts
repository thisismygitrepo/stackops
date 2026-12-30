import { useRead } from "../use_read";
import { useStale } from "../hooks";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { asError } from "../../../scripts/state";
import type { Preset } from "../context";
import { watchWhileVisible } from "../data";

export function route(hash: string) {
  let next: Preset | undefined;
  let update: ((preset: Preset) => void) | undefined;
  function usePreset() {
    const [preset, setPreset] = useState<Preset>(() => next ?? {});
    useLayoutEffect(() => {
      next = undefined;
      update = setPreset;
      return () => {
        update = undefined;
      };
    }, []);
    return preset;
  }
  function visit(preset: Preset, destination?: string) {
    if (update) update({ ...preset });
    else next = preset;
    go(destination ?? hash);
  }
  return { visit, usePreset };
}

export function useSection(section: string, target: string, ready: unknown) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (section !== target || !ready) return;
    const element = ref.current;
    element?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    element?.querySelector<HTMLInputElement>("input:not([disabled]), textarea")?.focus({ preventScroll: true });
  }, [section, target, ready]);
  return ref;
}

export function useLoad<T>(read: (signal: AbortSignal, fresh: boolean) => Promise<T>, interval?: number) {
  const { data, error, loading, load } = useRead(read);
  const ref = useRef<HTMLDivElement>(null);
  const reload = useCallback(() => load(false, "keep"), [load]);
  useStale(reload);
  useEffect(() => {
    if (interval && ref.current) return watchWhileVisible(ref.current, reload, interval);
  }, [interval, reload]);
  const refresh = useCallback(async () => {
    await load(true, "keep");
  }, [load]);
  return { data, error, loading, refresh, ref };
}

export function useProbe<K, T>(key: K | null, delay: number, read: (key: K, signal: AbortSignal) => Promise<T>) {
  const [result, setResult] = useState<{ key: K; data?: T; error?: Error }>();
  const run = useEffectEvent(read);
  useEffect(() => {
    setResult(undefined);
    if (key === null) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      run(key, controller.signal).then(
        data => {
          if (!controller.signal.aborted) setResult({ key, data });
        },
        cause => {
          if (!controller.signal.aborted) setResult({ key, error: asError(cause) });
        },
      );
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, delay]);
  return result && result.key === key ? result : undefined;
}
export function go(hash: string) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = hash;
}
