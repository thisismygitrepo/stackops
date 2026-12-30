import { lazy, Suspense, type ComponentType, type ReactNode } from "react";
import type { AppContext } from "./context";

export type PageProps = { context: AppContext; rest: string[] };
export type PanelLoader = () => Promise<ComponentType<PageProps>>;
const panels = new WeakMap<PanelLoader, ComponentType<PageProps>>();

export function Panel({ load, context, rest }: PageProps & { load: PanelLoader }) {
  let View = panels.get(load);
  if (!View) {
    View = lazy(async () => ({ default: await load() }));
    panels.set(load, View);
  }
  return (
    <Suspense
      fallback={
        <div role="status" aria-label="Loading">
          <div className="skeleton card" />
        </div>
      }
    >
      <View context={context} rest={rest} />
    </Suspense>
  );
}

export function Parts({ loaders, context, rest, children }: PageProps & { loaders: Record<string, PanelLoader>; children: ReactNode }) {
  const load = Object.hasOwn(loaders, rest[0]) && loaders[rest[0]];
  return <section className="view">{load ? <Panel load={load} context={context} rest={rest.slice(1)} /> : children}</section>;
}
