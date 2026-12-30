import { useEffect, useRef } from "react";
import type { startWatched } from "../security/tools_run";

export type Watched = Awaited<ReturnType<typeof startWatched>>;

export function useWatch() {
  const active = useRef(true);
  const current = useRef<Watched | undefined>(undefined);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      current.current?.show();
    };
  }, []);
  return async (task: Watched) => {
    if (!active.current) task.show();
    current.current = task;
    try {
      return await task.ended;
    } finally {
      current.current = undefined;
    }
  };
}
