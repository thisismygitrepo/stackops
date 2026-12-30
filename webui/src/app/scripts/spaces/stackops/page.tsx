import { lazy, useState } from "react";
import { toast } from "../../../../scripts/dom";
import { LinkCard } from "../../cards";
import type { Summary } from "./summaries";
import { Button } from "../../controls";
import { Panel, type PageProps, type PanelLoader } from "../../Panel";
import { AREAS, GROUP_VIEWS, addressOf, type Area } from "./words";

const Check = lazy(() => import("./check"));
const loaders: Record<string, PanelLoader> = {
  commands: async () => (await import("./commands")).Page,
  "python-api": async () => (await import("./python_api")).Page,
  guide: async () => (await import("./guide")).Page,
  offline: async () => (await import("./offline")).Page,
  maintain: async () => (await import("./maintain")).Page,
} satisfies Record<Exclude<Area, "check">, PanelLoader>;

function Overview() {
  const [summaries, setSummaries] = useState<Partial<Record<Area, Summary>>>({});
  const [checking, setChecking] = useState(false);
  async function check() {
    setChecking(true);
    try {
      const { summaries: readers } = await import("./summaries");
      const statuses = await Promise.all(
        AREAS.map(async ({ id }) => {
          const summary = await readers[id]().catch(() => ({ tone: "warn", text: "Unavailable" }));
          return [id, summary] as const;
        }),
      );
      setSummaries(Object.fromEntries(statuses));
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setChecking(false);
    }
  }
  return (
    <div className="stack">
      <div className="section-head">
        <h2>StackOps</h2>
        <span className="spacer" />
        <Button glyph="refresh" small disabled={checking} onClick={check}>
          {checking ? "Checking…" : "Check status"}
        </Button>
      </div>
      <div className="tool-grid">
        {AREAS.map(area => {
          const status = summaries[area.id];
          return (
            <LinkCard key={area.id} href={addressOf(area.id)} name={area.commands[0]} {...area}>
              {status && <em className={"stackops-glance " + status.tone}>{status.text}</em>}
            </LinkCard>
          );
        })}
      </div>
    </div>
  );
}

export default function StackOps({ context, rest }: PageProps) {
  const id = GROUP_VIEWS[rest[0]] ?? rest[0];
  if (id === "check") return <Check context={context} />;
  const load = Object.hasOwn(loaders, id) && loaders[id];
  return load ? <Panel context={context} rest={rest.slice(1)} load={load} /> : <Overview />;
}
