import { useLayoutEffect, useMemo, useRef } from "react";
import type { RunView, ScanOverviewRunSummary } from "../../../../api/contracts";
import { Icon } from "../../../../scripts/dom";
import { Tile } from "../../cards";
import type { AppContext } from "../../context";
import { Button } from "../../controls";
import { countUp, rise } from "../../motion";
import { dataTable } from "../../result_view";
import { toolButton } from "../../space_kit";
import { copyChip } from "../../widgets";
import { usePanelQuery } from "../query_panel";
import { TargetGroups } from "./app_rows";
import type { ScanStarter } from "./scan_start";
import { RUN_STATES, runTiming, SCANS_HASH, scopeTitle } from "./words";

const ACCOUNT_NUMBERS = ["requests", "success", "expected", "failed", "in_flight", "retries", "failovers"];
type Props = { context: AppContext; starter: ScanStarter };

function Stats({ run }: { run: ScanOverviewRunSummary }) {
  const stats = useRef<HTMLDivElement>(null);
  const flagged = (run.counts.flagged ?? 0) + (run.counts.review ?? 0);
  const unanswered = run.targets - (run.counts.clean ?? 0) - flagged;
  const tiles = [
    [
      "report",
      252,
      "Files in this scan",
      run.targets,
      run.scope === "all" ? "every installed app" : run.scope === "path" ? "one file" : "the apps that were picked",
    ],
    ["check", 155, "Clean", run.counts.clean ?? 0, "no engine flagged them"],
    ["alert", 345, "Flagged", flagged, flagged ? "by at least one engine" : "nothing was flagged"],
    ["info", 35, "Without an answer", unanswered, unanswered ? "failed, or never reached" : "every file got one"],
  ] as const;
  useLayoutEffect(() => {
    const list = rise(stats.current!);
    list.querySelectorAll("strong").forEach((value, index) => countUp(value, tiles[index][3]));
  }, [run]);
  return (
    <div ref={stats} className="stats">
      {tiles.map(([icon, hue, label, , hint]) => (
        <div className="stat lit ready" key={label}>
          <Tile icon={icon} hue={hue} size={38} />
          <div className="stat-text">
            <span className="stat-label">{label}</span>
            <strong>—</strong>
            <span className="stat-hint">{hint}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function Back() {
  return (
    <a className="btn small" href={SCANS_HASH}>
      <Icon name="back" size={14} />
      <span>All scans</span>
    </a>
  );
}

function Report({ context: { tools, activity }, starter, data }: Props & { data: RunView }) {
  const { run, accounts, targets, engines } = data;
  const [label, tone] = RUN_STATES[run.status];
  const again = { all: starter.everything, apps: () => starter.apps(run.requested), path: () => starter.path(run.requested[0]) }[run.scope];
  const id = useMemo(() => copyChip(run.run_id, `Scan ${run.run_id.slice(0, 16)}`), [run.run_id]);
  const table = useMemo(
    () =>
      accounts.length
        ? dataTable(
            accounts.map(account => ({
              ...account,
              ...Object.fromEntries(ACCOUNT_NUMBERS.map(key => [key, Number(account[key])])),
            })),
          )
        : null,
    [accounts],
  );
  const install = useMemo(
    () =>
      targets.some(target => target.app_url) &&
      toolButton(tools, "devops security install", {
        label: "Install its clean apps",
        glyph: "download",
        preset: { run: run.run_id, all_apps: "on" },
      }),
    [tools, run.run_id, targets],
  );
  const save = useMemo(
    () =>
      toolButton(tools, "devops security export", {
        label: "Export",
        glyph: "up",
        preset: { run: run.run_id },
      }),
    [tools, run.run_id],
  );

  return (
    <div className="stack">
      <header className="scan-head">
        <Back />
        <div className="scan-title">
          <h2>{scopeTitle(run)}</h2>
          <span className={`pill ${tone}`}>{label}</span>
        </div>
        <span className="spacer" />
        {install && install}
        {save && save}
        <Button primary glyph="shield" onClick={again}>
          Scan these again
        </Button>
      </header>
      <div className="project-facts">
        <span className="fact" title={new Date(run.started_at).toLocaleString()}>
          <Icon name="clock" size={13} />
          {runTiming(run)}
        </span>
        <span className="fact">
          <Icon name="cpu" size={13} />
          {run.hostname}
        </span>
        {id}
      </div>
      {(run.message || run.status === "running") && (
        <div className="session-row">
          <Tile icon="info" hue={tone === "warn" ? 35 : tone === "bad" ? 345 : tone === "good" ? 155 : 252} size={36} />
          <div className="session-text">
            <strong>{run.message ?? "No final status was recorded"}</strong>
            {run.status === "running" && <span className="dim">The scan may still be going, or it was stopped abruptly.</span>}
          </div>
        </div>
      )}
      <Stats run={run} />
      <TargetGroups activity={activity} targets={targets} engines={engines} starter={run.scope === "path" ? undefined : starter} />
      {table && (
        <section className="block">
          <div className="section-head">
            <h2>VirusTotal requests</h2>
          </div>
          {table}
        </section>
      )}
    </div>
  );
}

export default function ScanDetail({ context, starter, id }: Props & { id: string }) {
  const args = useMemo(() => ["devops", "security", "report", "--run", id, "--json"], [id]);
  const { data, error, refresh } = usePanelQuery<RunView>(args);
  return (
    <div className="security-section">
      <div className="scan-opened scan-swap">
        {data ? (
          <Report data={data} context={context} starter={starter} />
        ) : (
          <>
            <Back />
            {error ? (
              <div className="notice bad">
                <span className="notice-glyph">
                  <Icon name="alert" size={22} />
                </span>
                <h3>This scan didn't load</h3>
                <p>{error}</p>
                <Button glyph="refresh" small onClick={refresh}>
                  Try again
                </Button>
              </div>
            ) : (
              [0, 1, 2, 3].map(index => <div key={index} className="skeleton row" />)
            )}
          </>
        )}
      </div>
    </div>
  );
}
