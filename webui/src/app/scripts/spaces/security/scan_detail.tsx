import { useEffect, useEffectEvent, useMemo, useRef } from "react";
import type { RunView, ScanOverviewRunSummary, ScanOverviewTargetView } from "../../../../api/contracts";
import { Icon } from "../../../../scripts/dom";
import type { AppContext } from "../../context";
import { Button } from "../../controls";
import { watchWhileVisible } from "../../data";
import { dataTable } from "../../result_view";
import { toolButton } from "../../space_kit";
import { copyChip } from "../../widgets";
import { plural } from "../../words";
import { usePanelQuery } from "../query_panel";
import { TargetGroups } from "./app_rows";
import type { ScanStarter } from "./scan_start";
import { Failed, StandingCard } from "./standing";
import { useScanning } from "./use_scanning";
import { runTiming, SCANS_HASH, scopeTitle } from "./words";

const REFRESH_MILLISECONDS = 10_000;
const ACCOUNT_NUMBERS = ["requests", "success", "expected", "failed", "in_flight", "retries", "failovers"];
type Props = { context: AppContext; starter: ScanStarter };

const engines = (target: ScanOverviewTargetView) => `${target.flagged_engines} of ${plural(target.verdict_engines, "antivirus engine")}`;

// What one scan found, in the words the page opens with for this machine: a detection first, then a scan that did not get to the end, then
// files left without an answer, and only then "clean".
function finding(run: ScanOverviewRunSummary, targets: ScanOverviewTargetView[], going: boolean) {
  const count = (verdict: ScanOverviewTargetView["verdict"]) => run.counts[verdict] ?? 0;
  const flagged = targets.filter(target => target.verdict === "flagged");
  const review = targets.filter(target => target.verdict === "review");
  const answered = count("clean") + count("flagged") + count("review");
  const so_far = `${answered} of ${plural(run.targets, "file")} had an answer`;
  if (flagged.length > 0)
    return [
      "bad",
      `${plural(flagged.length, "file")} flagged${review.length ? `, ${review.length} worth a look` : ""}`,
      flagged.length === 1
        ? `${flagged[0].name} was flagged by ${engines(flagged[0])}. That many is rarely a false alarm. Open it to see what they found.`
        : "Several antivirus engines report a problem with each of them, which is rarely a false alarm. Open one to see what they found.",
    ];
  if (review.length > 0)
    return [
      "warn",
      `${plural(review.length, "file")} worth a look`,
      review.length === 1
        ? `${review[0].name} was flagged by ${engines(review[0])}. So few is often a false alarm. Open it to see what was found.`
        : "Only a few antivirus engines flagged each of them, which is often a false alarm. Open one to see what was found.",
    ];
  if (run.status === "running")
    return going
      ? ["", "This scan is running", `Files are listed as VirusTotal answers: ${so_far} so far.`]
      : ["warn", "This scan did not finish", `It stopped without saving how it ended; ${so_far} before that.`];
  if (run.status === "failed") return ["warn", "This scan failed", run.message ?? "Nothing was checked."];
  if (run.status === "interrupted") return ["warn", "This scan was stopped early", `${run.message ?? "It did not get to every file."} ${so_far}.`];
  if (run.targets === 0) return ["", "Nothing matched", run.message ?? "No installed app has that name, so nothing was checked."];
  if (answered < run.targets)
    return [
      "",
      `Nothing flagged, ${plural(run.targets - answered, "file")} without an answer`,
      "Their check failed, or no engine gave a verdict. Scan them again to find out.",
    ];
  return [
    "good",
    run.targets === 1 ? `${targets[0]?.name ?? "The file"} is clean` : "Everything in this scan is clean",
    run.targets === 1 ? "No antivirus engine flagged it." : `No antivirus engine flagged any of the ${run.targets} files.`,
  ];
}

function Back() {
  return (
    <a className="btn small" href={SCANS_HASH}>
      <Icon name="back" size={14} />
      <span>All scans</span>
    </a>
  );
}

function Report({ context: { tools, activity }, starter, data, going }: Props & { data: RunView; going: boolean }) {
  const { run, accounts, targets, engines: answers } = data;
  const again = { all: () => starter.everything(), apps: () => starter.apps(run.requested), path: () => starter.path(run.requested[0]) }[run.scope];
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
  const save = useMemo(() => toolButton(tools, "devops security export", { label: "Export", glyph: "up", preset: { run: run.run_id } }), [tools, run.run_id]);
  const [found, title, body] = finding(run, targets, going);
  const count = (verdict: ScanOverviewTargetView["verdict"]) => run.counts[verdict] ?? 0;

  return (
    <div className="stack">
      <header className="scan-head">
        <Back />
        <div className="scan-title">
          <h2>{scopeTitle(run)}</h2>
        </div>
        <span className="spacer" />
        {install && install}
        {save && save}
        {/* Scanning every app again is the page's own button, so only a narrower scan gets one here. */}
        {!going && run.scope !== "all" && (
          <Button glyph="shield" onClick={again}>
            {run.targets === 1 ? "Scan it again" : "Scan these again"}
          </Button>
        )}
      </header>
      <StandingCard
        tone={found}
        title={title}
        body={body}
        standing={{ flagged: count("flagged"), review: count("review"), clean: count("clean"), total: run.targets }}
        settled={going}
        facts={
          <>
            <span className="fact" title={new Date(run.started_at).toLocaleString()}>
              <Icon name="clock" size={13} />
              {runTiming(run)}
            </span>
            <span className="fact" title="The machine this scan ran on">
              <Icon name="cpu" size={13} />
              {run.hostname}
            </span>
            {id}
          </>
        }
      />
      <TargetGroups activity={activity} targets={targets} engines={answers} starter={run.scope === "path" || going ? undefined : starter} />
      {table && (
        <details className="fold">
          <summary>
            <Icon name="chevron" size={13} />
            <span>Requests made to VirusTotal, by account</span>
            <b>{accounts.length}</b>
          </summary>
          {table}
        </details>
      )}
    </div>
  );
}

export default function ScanDetail({ context, starter, id }: Props & { id: string }) {
  const section = useRef<HTMLDivElement>(null);
  const args = useMemo(() => ["devops", "security", "report", "--run", id, "--json"], [id]);
  const { data, error, loading, refresh } = usePanelQuery<RunView>(args);
  const going = useScanning(context.activity) && data?.run.status === "running";
  const update = useEffectEvent(() => {
    if (!loading) refresh();
  });
  useEffect(() => {
    if (going && section.current) return watchWhileVisible(section.current, update, REFRESH_MILLISECONDS);
  }, [going]);
  return (
    <div ref={section} className="security-section">
      <div className="scan-opened scan-swap">
        {data ? (
          <Report data={data} context={context} starter={starter} going={going} />
        ) : (
          <>
            <Back />
            {error ? (
              <Failed
                title="This scan didn't load"
                plain="StackOps could not read this scan. It may have been removed since the list was read."
                error={error}
                retry={refresh}
              />
            ) : (
              <>
                <div className="skeleton posture-wait" />
                {[0, 1, 2].map(index => (
                  <div key={index} className="skeleton row" />
                ))}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
