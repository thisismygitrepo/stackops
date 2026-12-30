import { useEffect, useState, type CSSProperties } from "react";
import type { RepositoryListing, SessionMultiplexer, StatusLevel, StatusSection, StatusSnapshot } from "../../../api/contracts";
import { Icon } from "../../../scripts/dom";
import { on } from "../../../scripts/state";
import { query, software } from "../data";

type Sessions = { backend: SessionMultiplexer; sessions: { attached?: boolean }[] };
type Health = Partial<Record<StatusSection, { summary: string; level: StatusLevel }>>;
type Count = { count: number; hint: string };
type Metric = {
  glyph: string;
  hue: number;
  label: string;
  href: string;
  read: () => Promise<Count>;
};

const METRICS = [
  {
    glyph: "apps",
    hue: 252,
    label: "Apps installed",
    href: "#/apps",
    async read() {
      const { apps } = await software();
      return { count: apps.filter(app => app.installed).length, hint: `of ${apps.length} in the catalog` };
    },
  },
  {
    glyph: "branch",
    hue: 150,
    label: "Projects",
    href: "#/projects",
    async read() {
      const { json } = await query<RepositoryListing[]>(["devops", "repos", "list", "--json"]);
      const repos = Array.isArray(json) ? json : [];
      const changed = repos.filter(repo => repo.state === "Changed").length;
      return { count: repos.length, hint: changed ? `${changed} with changes` : "all clean" };
    },
  },
  {
    glyph: "layers",
    hue: 290,
    label: "Sessions",
    href: "#/sessions",
    async read() {
      const { json } = await query<Sessions>(["terminal", "summary", "--json"]);
      const sessions = json?.sessions ?? [];
      const hint = json?.backend === "tuios" ? `${sessions.filter(session => session.attached).length} attached` : `on ${json?.backend}`;
      return { count: sessions.length, hint };
    },
  },
  {
    glyph: "bot",
    hue: 20,
    label: "Agents",
    href: "#/agents",
    async read() {
      const { json } = await query<StatusSnapshot>(["agents", "status", "--json"]);
      const agents = json?.agents ?? [];
      const working = agents.filter(agent => agent.status === "working").length;
      return { count: agents.length, hint: agents.length ? `${working} working` : "none running" };
    },
  },
] satisfies Metric[];

const CHECKS = [
  ["shell", "Shell profile", "#/sessions/shell-profile"],
  ["ssh", "SSH", "#/network"],
  ["backup", "Backups", "#/data"],
] as const;
const TONES = { ready: "good", attention: "warn", error: "bad" } satisfies Record<StatusLevel, string>;

async function readHealth(): Promise<Health> {
  const { json } = await query<Health>(["devops", "self", "status", "--shell", "--ssh", "--backup", "--json"]);
  return json ?? {};
}

function useOverviewValue<T>(read: () => Promise<T>) {
  const [value, setValue] = useState<T | null>();
  useEffect(() => {
    let revision = 0;
    function refresh() {
      const current = ++revision;
      read().then(
        next => {
          if (revision === current) setValue(next);
        },
        () => {
          if (revision === current) setValue(null);
        },
      );
    }
    refresh();
    const unsubscribe = on("data-stale", refresh);
    return () => {
      revision++;
      unsubscribe();
    };
  }, [read]);
  return value;
}

function Stat({ metric, index }: { metric: Metric; index: number }) {
  const result = useOverviewValue(metric.read);
  return (
    <a className={`stat lit rise${result === undefined ? "" : " ready"}`} href={metric.href} style={{ "--i": index } as CSSProperties}>
      <span className="tile" style={{ "--hue": metric.hue, "--size": "38px" } as CSSProperties}>
        <Icon name={metric.glyph} size={17} />
      </span>
      <div className="stat-text">
        <span className="stat-label">{metric.label}</span>
        <strong>{result?.count.toLocaleString() ?? "—"}</strong>
        <span className="stat-hint">{result === null ? "Unavailable right now" : result?.hint}</span>
      </div>
    </a>
  );
}

export function HomeStatus() {
  const health = useOverviewValue(readHealth);
  return (
    <>
      <div className="stats">
        {METRICS.map((metric, index) => (
          <Stat key={metric.href} metric={metric} index={index} />
        ))}
      </div>
      <div className="home-health">
        {CHECKS.map(([key, label, href]) => {
          const status = health?.[key];
          return (
            <a href={href} key={key}>
              <span>{label}</span>
              <span className={`pill ${status ? TONES[status.level] : ""}`}>
                {health === undefined ? "Checking…" : (status?.summary ?? "Unavailable")}
              </span>
            </a>
          );
        })}
      </div>
    </>
  );
}
