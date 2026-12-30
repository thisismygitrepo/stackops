import { useCallback } from "react";
import { useRead } from "../use_read";
import { useStale } from "../hooks";

export function usePageRead<T>(read: (signal: AbortSignal) => Promise<T>) {
  const { load: fetchPage, ...reading } = useRead(read);
  const load = useCallback((quiet: boolean) => fetchPage(false, quiet ? "quiet" : "clear"), [fetchPage]);
  const refresh = useCallback(async () => {
    await load(false);
  }, [load]);
  useStale(refresh);
  return { ...reading, load, refresh };
}

export function toggled<T>(current: ReadonlySet<T>, item: T) {
  const next = new Set(current);
  if (!next.delete(item)) next.add(item);
  return next;
}
