import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { AppContext, Part } from "./context";

export type PageProps = { context: AppContext; rest: string[] };
export type PanelLoader = () => Promise<(context: AppContext) => Part>;
type Loaded = { load: PanelLoader } & ({ part: Part } | { error: unknown });
const panels = new WeakMap<PanelLoader, Part>();

// Keep the route visible while a feature module loads. A superseded import must never start its controller or a read.
export function Panel({ load, context, rest }: PageProps & { load: PanelLoader }) {
  const host = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<Loaded>();
  const part = loaded?.load === load && "part" in loaded ? loaded.part : panels.get(load);

  useEffect(() => {
    if (part) return;
    let cancelled = false;
    load().then(create => {
      if (cancelled) return;
      const page = create(context);
      panels.set(load, page);
      setLoaded({ load, part: page });
    }).catch((error: unknown) => { if (!cancelled) setLoaded({ load, error }); });
    return () => { cancelled = true; };
  }, [context, load, part]);

  useLayoutEffect(() => {
    if (!part) return;
    part.element.classList.add("space-part");
    part.element.hidden = false;
    host.current!.append(part.element);
    return () => {
      part.element.hidden = true;
      part.element.remove();
    };
  }, [part]);
  useLayoutEffect(() => { part?.show(rest); }, [part, rest]);

  if (loaded?.load === load && "error" in loaded) throw loaded.error;
  if (!part) return <div role="status" aria-label="Loading"><div className="skeleton card" /></div>;
  return <div style={{ display: "contents" }} ref={host} />;
}

export function Parts({ loaders, context, rest, children }: PageProps & { loaders: Record<string, PanelLoader>; children: ReactNode }) {
  const load = Object.hasOwn(loaders, rest[0]) && loaders[rest[0]];
  return <section className="view">{load
    ? <Panel load={load} context={context} rest={rest.slice(1)} />
    : children}</section>;
}
