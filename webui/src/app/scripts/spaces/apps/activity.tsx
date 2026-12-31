import { useCallback, useEffect, useRef, useState } from "react";
import type { ActivityView } from "../../../../api/contracts";
import { on, request } from "../../../../scripts/state";
import type { AppContext, Preset } from "../../context";
import { Button } from "../../controls";
import { recall, remember } from "../../memory";
import { olderServer } from "../../server_restart";
import { Dates } from "./activity_dates";
import { prepare, type Model } from "./activity_model";
import { Report } from "./activity_toolbar";
import { ACTIVITY_HASH, ADDRESS, CATALOG_CHOICES, REFRESH_PATH, REPORT_PATH, SORTS, catalogOf, type Scope } from "./activity_words";
import "../../../styles/app_activity.css";

type Arrival = { preset: Preset; tool: "report" | "refresh" };
type Props = { context: AppContext; rest: string[]; refresh: number; openApp: (name: string) => void };
let arrival: Arrival | null = null;

export function open(context: AppContext, { preset, tool }: Arrival) {
  if (preset?.path || preset?.report_path) return context.tools.open(tool === "refresh" ? REFRESH_PATH : REPORT_PATH, { plain: true, preset });
  arrival = { preset, tool };
  if (location.hash === ACTIVITY_HASH) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = ACTIVITY_HASH;
}

function saved() {
  const kept = recall("apps activity");
  const catalog = CATALOG_CHOICES.find((id) => id === kept.get("catalog")) ?? "both";
  const sort = SORTS.find(([id]) => id === kept.get("sort"))?.[0] ?? "oldest";
  return { catalog, sort };
}

export default function ProjectActivity({ context, rest, refresh, openApp }: Props) {
  const [model, setModel] = useState<Model>();
  // `file` says the cause is what the built-in catalog file holds; anything else is the server or the connection, in words for people already.
  const [failure, setFailure] = useState<{ message: string; file: boolean }>();
  const [initial, setInitial] = useState(saved);
  const [point, setPoint] = useState<{ catalog: Scope } | null>(null);
  const revision = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++revision.current;
    try {
      const view = await request<ActivityView>("GET", ADDRESS);
      if (mine !== revision.current) return null;
      const next = prepare(view);
      setModel(next);
      setFailure(undefined);
      return next;
    } catch (error) {
      if (mine === revision.current) {
        const status = error instanceof Error && "status" in error ? error.status : 0;
        setFailure({ message: status === 404 ? olderServer() : error instanceof Error ? error.message : String(error), file: status === 500 });
      }
      return null;
    }
  }, []);

  useEffect(() => {
    const given = arrival;
    arrival = null;
    if (given?.tool === "refresh") setPoint({ catalog: catalogOf(given.preset?.source) ?? "both" });
    if (given?.tool === "report") {
      const current = saved();
      const catalog = catalogOf(given.preset?.source) ?? current.catalog;
      const sort = String(given.preset?.reverse) === "true" ? "newest" : current.sort;
      setInitial({ catalog, sort });
      remember("apps activity", new Map([["catalog", catalog], ["sort", sort]]));
    }
    void reload();
    const unsubscribe = on("data-stale", () => { void reload(); });
    return () => { unsubscribe(); revision.current++; };
  }, [refresh, reload, rest]);

  return (
    <div className="apps-activity">
      {failure && <div className="apps-activity-problem">
        <div className="notice bad">
          <h3>The app catalog didn't load</h3>
          {failure.file ? <>
            <p>Something in the built-in catalog file is not written the way StackOps reads it.</p>
            <details className="problem-details"><summary>Details</summary><p>{failure.message}</p></details>
          </> : <p>{failure.message}</p>}
          <Button small glyph="refresh" onClick={reload}>Try again</Button>
        </div>
      </div>}
      {!model && !failure && <div className="apps-activity-waiting">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton row" />)}</div>}
      {model && <div className="apps-activity-body">
        <Dates context={context} model={model} point={point} reload={reload} />
        <Report key={`${initial.catalog}:${initial.sort}`} context={context} model={model} initial={initial} openApp={openApp} />
      </div>}
    </div>
  );
}
