import { useState } from "react";
import { LinkCard } from "../../cards";
import type { AppContext, Part } from "../../context";
import { Button } from "../../controls";
import { Panel, type PageProps, type PanelLoader } from "../../Panel";
import { AREAS, GROUP_VIEWS, addressOf, type Area } from "./words";

type Summary = { text: string; tone: string };
type View = { createPart(context: AppContext): Part; glance(): Promise<Summary> };

const views = {
  commands: () => import("./commands"),
  "python-api": () => import("./python_api"),
  guide: () => import("./guide"),
  offline: () => import("./offline"),
  maintain: () => import("./maintain"),
  check: () => import("./check"),
} satisfies Record<Area, () => Promise<View>>;
const loaders = new Map<string, PanelLoader>(Object.entries(views).map(([name, load]) => [name, async () => (await load()).createPart]));

function Overview() {
  const [summaries, setSummaries] = useState<Partial<Record<Area, Summary>>>({});
  const [checking, setChecking] = useState(false);
  async function check() {
    setChecking(true);
    const statuses = await Promise.all(AREAS.map(async ({ id }) => {
      const summary = await views[id]().then(view => view.glance()).catch(() => ({ tone: "warn", text: "Unavailable" }));
      return [id, summary] as const;
    }));
    setSummaries(Object.fromEntries(statuses));
    setChecking(false);
  }
  return <div className="stack">
    <div className="section-head"><h2>StackOps</h2><span className="spacer" />
      <Button glyph="refresh" small disabled={checking} onClick={check}>{checking ? "Checking…" : "Check status"}</Button>
    </div>
    <div className="tool-grid">{AREAS.map(area => {
      const status = summaries[area.id];
      return <LinkCard key={area.id} href={addressOf(area.id)} name={area.commands[0]} {...area}>
        {status && <em className={"stackops-glance " + status.tone}>{status.text}</em>}
      </LinkCard>;
    })}</div>
  </div>;
}

export default function StackOps({ context, rest }: PageProps) {
  const load = loaders.get(GROUP_VIEWS[rest[0]] ?? rest[0]);
  return load ? <Panel context={context} rest={rest.slice(1)} load={load} /> : <Overview />;
}
