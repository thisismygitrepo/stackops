import { lazy, useEffect, useState } from "react";
import { LinkCard } from "../../cards";
import { useStale } from "../../hooks";
import type { Summary } from "./summaries";
import { Panel, type PageProps, type PanelLoader } from "../../Panel";
import { AREAS, GROUP_VIEWS, addressOf, type Area } from "./words";
import "../../../styles/stackops_page.css";

const Check = lazy(() => import("./check"));
const loaders: Record<string, PanelLoader> = {
  commands: async () => (await import("./commands")).Page,
  "python-api": async () => (await import("./python_api")).Page,
  guide: async () => (await import("./guide")).Page,
  offline: async () => (await import("./offline")).Page,
  maintain: async () => (await import("./maintain")).Page,
} satisfies Record<Exclude<Area, "check">, PanelLoader>;

// The six views as cards, each with a line on how its subject stands. The lines are read on arrival, each on its own, so a slow one does
// not hold the others back.
function Overview() {
  const [summaries, setSummaries] = useState<Partial<Record<Area, Summary>>>({});
  const [revision, setRevision] = useState(0);
  useStale(() => setRevision(value => value + 1));
  useEffect(() => {
    let current = true;
    void import("./summaries").then(({ summaries: readers }) => {
      for (const { id } of AREAS) {
        readers[id]()
          .catch((): Summary => ({ tone: "warn", text: "Could not be read" }))
          .then(summary => {
            if (current) setSummaries(before => ({ ...before, [id]: summary }));
          });
      }
    });
    return () => {
      current = false;
    };
  }, [revision]);
  return (
    <div className="stackops-overview">
      {AREAS.map(area => {
        const status = summaries[area.id];
        return (
          <LinkCard key={area.id} href={addressOf(area.id)} name={area.commands[0]} {...area}>
            <em className={"stackops-glance " + (status ? status.tone : "wait")}>{status ? status.text : "Reading"}</em>
          </LinkCard>
        );
      })}
    </div>
  );
}

export default function StackOps({ context, rest }: PageProps) {
  const id = GROUP_VIEWS[rest[0]] ?? rest[0];
  const load = Object.hasOwn(loaders, id) && loaders[id];
  if (id !== "check" && !load) return <Overview />;
  return <div className="stackops-part">{load ? <Panel context={context} rest={rest.slice(1)} load={load} /> : <Check context={context} />}</div>;
}
