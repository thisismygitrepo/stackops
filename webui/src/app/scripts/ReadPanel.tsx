import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon } from "../../scripts/dom";
import { on } from "../../scripts/state";
import { usePanelQuery } from "./spaces/query_panel";
import { problemNotice } from "./widgets";

export function useReading<T>(read: (signal: AbortSignal) => Promise<T>) {
  const [data, setData] = useState<T>();
  useEffect(() => {
    let current: AbortController;
    const update = () => {
      current?.abort();
      const controller = (current = new AbortController());
      read(controller.signal).then(
        value => {
          if (!controller.signal.aborted) setData(value);
        },
        () => {},
      );
    };
    update();
    const remove = on("data-stale", update);
    return () => {
      remove();
      current.abort();
    };
  }, [read]);
  return data;
}

type Props<T> = {
  title: string;
  path: string;
  actions?: ReactNode;
  count: (data: T) => string;
  children: (data: T) => ReactNode;
};

export function ReadPanel<T>({ title, path, actions, count, children }: Props<T>) {
  const args = useMemo(() => [...path.split(" "), "--json"], [path]);
  const { data, error: problem, loading, refresh } = usePanelQuery<T>(args);
  const label = "Refresh " + title.toLowerCase();
  return (
    <section className={loading ? "panel loading" : "panel"}>
      <header className="panel-head">
        <h2>{title}</h2>
        <span className="count">{data && count(data)}</span>
        <span className="spacer" />
        {actions}
        <button type="button" className="icon-btn" title={label} aria-label={label} onClick={refresh}>
          <Icon name="refresh" />
        </button>
      </header>
      <div className="panel-body">
        {problem ? (
          problemNotice({ error: problem, retry: refresh })
        ) : data ? (
          children(data)
        ) : (
          <div className="skeleton card" />
        )}
      </div>
    </section>
  );
}
