import { asError } from "../../scripts/state";
import { useState, useEffect, useCallback, useRef } from "react";

type Reader<T> = (signal: AbortSignal, fresh: boolean) => Promise<T>;
type Result<T> = { read: Reader<T>; data?: T; error?: Error; loading: boolean; time?: number };
type Failure = "clear" | "keep" | "quiet";
export function useRead<T>(read: Reader<T>) {
  const [result, setResult] = useState<Result<T>>();
  const active = useRef<AbortController>(null);
  const mounted = useRef<Reader<T>>(null);
  const load = useCallback(
    async (fresh: boolean, failure: Failure) => {
      if (mounted.current !== read) return;
      active.current?.abort();
      const controller = (active.current = new AbortController());
      const { signal } = controller;
      setResult(previous => (previous?.read === read ? { ...previous, loading: true, error: undefined } : { read, loading: true }));
      try {
        const data = await read(signal, fresh);
        if (signal.aborted) return;
        setResult({ read, loading: false, time: Date.now(), data });
        return data;
      } catch (cause) {
        if (signal.aborted) return;
        const error = asError(cause);
        setResult(previous => {
          if (failure === "clear" || previous?.read !== read || previous.data === undefined) return { read, loading: false, error };
          return { ...previous, loading: false, error: failure === "quiet" ? undefined : error };
        });
      }
    },
    [read],
  );
  const refresh = useCallback(() => {
    void load(false, "clear");
  }, [load]);
  useEffect(() => {
    mounted.current = read;
    refresh();
    return () => {
      mounted.current = null;
      active.current?.abort();
    };
  }, [read, refresh]);
  const current = result?.read === read ? result : undefined;
  return { data: current?.data, error: current?.error, time: current?.time, loading: current?.loading ?? true, load, refresh };
}
export function useLifetime() {
  const current = useRef<AbortController>(null);
  useEffect(() => {
    const controller = (current.current = new AbortController());
    return () => controller.abort();
  }, []);
  return useCallback(() => current.current!.signal, []);
}

export function useLookup<T>(path: string, read: (text: string, signal: AbortSignal) => Promise<T>, delay: number) {
  return useRead(
    useCallback(
      async (signal: AbortSignal) => {
        if (!path) return null;
        if (delay)
          await new Promise<void>(resolve => {
            const timer = window.setTimeout(resolve, delay);
            signal.addEventListener(
              "abort",
              () => {
                clearTimeout(timer);
                resolve();
              },
              { once: true },
            );
          });
        signal.throwIfAborted();
        return read(path, signal);
      },
      [path, read, delay],
    ),
  );
}
