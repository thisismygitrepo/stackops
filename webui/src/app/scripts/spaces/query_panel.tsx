import { useEffect, useState } from "react";
import { on } from "../../../scripts/state";
import { query } from "../data";

type QueryState<T> = { data?: T; error?: string; loading: boolean };

// One read-only command's answer for a panel: read on arrival, again when the page's data goes stale, and afresh on `refresh`.
export function usePanelQuery<T>(args: string[]) {
  const [state, setState] = useState<QueryState<T>>({ loading: true });
  const [attempt, setAttempt] = useState({ fresh: false });
  useEffect(() => on("data-stale", () => setAttempt({ fresh: false })), []);
  useEffect(() => {
    let current = true;
    setState(previous => (previous.loading ? previous : { ...previous, loading: true }));
    query<T>(args, attempt.fresh)
      .then(({ json }) => {
        if (json === undefined) throw new Error("Nothing came back to show.");
        if (current) setState({ data: json, loading: false });
      })
      .catch((error: unknown) => {
        if (current) setState({ error: error instanceof Error ? error.message : String(error), loading: false });
      });
    return () => {
      current = false;
    };
  }, [args, attempt]);
  return { ...state, refresh: () => setAttempt({ fresh: true }) };
}
