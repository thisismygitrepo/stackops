import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { InstalledAppView } from "../../../../api/contracts";
import { Icon } from "../../../../scripts/dom";
import type { AppContext } from "../../context";
import { Button, Search } from "../../controls";
import { watchWhileVisible } from "../../data";
import { plural, relativeTime } from "../../words";
import type { usePanelQuery } from "../query_panel";
import { TargetGroups } from "./app_rows";
import type { ScanStarter, ScanStatus } from "./scan_start";
import { Setup } from "./setup";
import { Failed, StandingCard } from "./standing";
import { useScanning } from "./use_scanning";
import { groupOf, needsScan, RUN_STATES, SCANS_HASH } from "./words";

const REFRESH_MILLISECONDS = 10_000;
// The four ways an app can stand add up to all of them, so they are the ring's parts and the list's filters at once.
const FILTERS = [
  ["all", "All", ""],
  ["flagged", "Flagged", "bad"],
  ["review", "Worth a look", "warn"],
  ["scan", "To scan", "none"],
  ["clean", "Clean", "good"],
] as const;
type Filter = (typeof FILTERS)[number][0];
type Lists = Record<Filter, InstalledAppView[]>;
export type StatusQuery = ReturnType<typeof usePanelQuery<ScanStatus>>;
type Props = Pick<AppContext, "activity"> & { starter: ScanStarter; status: StatusQuery };

const engines = (app: InstalledAppView) => `${app.flagged_engines} of ${plural(app.verdict_engines, "antivirus engine")}`;

function headline(apps: InstalledAppView[], { flagged, review, scan }: Lists) {
  if (flagged.length > 0)
    return [
      "bad",
      `${plural(flagged.length, "app")} flagged${review.length ? `, ${review.length} worth a look` : ""}`,
      flagged.length === 1
        ? `${flagged[0].name} was flagged by ${engines(flagged[0])}. That many is rarely a false alarm. Open it to see what they found.`
        : "Several antivirus engines report a problem with each of them, which is rarely a false alarm. Open one to see what they found.",
    ];
  if (review.length > 0)
    return [
      "warn",
      `${plural(review.length, "app")} worth a look`,
      review.length === 1
        ? `${review[0].name} was flagged by ${engines(review[0])}. So few is often a false alarm. Open it to see what was found.`
        : "Only a few antivirus engines flagged each of them, which is often a false alarm. Open one to see what was found.",
    ];
  if (apps.every(app => app.verdict === "unchecked"))
    return [
      "",
      "Nothing has been checked yet",
      `A scan asks VirusTotal's antivirus engines about ${apps.length === 1 ? "the app" : `each of the ${apps.length} apps`} installed here, and keeps their answers.`,
    ];
  if (scan.length > 0)
    return [
      "",
      `Nothing flagged, ${plural(scan.length, "app")} left to scan`,
      "Those were never checked, were changed after their check, or could not be checked.",
    ];
  return [
    "good",
    "Everything is clean",
    apps.length === 1 ? "No antivirus engine flagged the app installed here." : `No antivirus engine flagged any of the ${apps.length} apps installed here.`,
  ];
}

type OverviewProps = Omit<Props, "status"> & { data: ScanStatus; scanning: boolean; loading: boolean; refresh(): void };
function Overview({ activity, starter, data, scanning, loading, refresh }: OverviewProps) {
  const { apps, accounts, latest_run: latest } = data;
  const [filter, setFilter] = useState<Filter>("all");
  const [text, setText] = useState("");
  const term = text.trim().toLowerCase();
  const lists = useMemo<Lists>(() => {
    const groups = Object.groupBy(apps, groupOf);
    return { all: apps, flagged: groups.flagged ?? [], review: groups.review ?? [], scan: apps.filter(needsScan), clean: groups.clean ?? [] };
  }, [apps]);
  const shown = lists[filter].length ? filter : "all";
  const found = useMemo(
    () => (term ? lists[shown].filter(app => `${app.name} ${app.path}`.toLowerCase().includes(term)) : lists[shown]),
    [shown, lists, term],
  );
  if (!apps.length)
    return (
      <div className="notice">
        <span className="notice-glyph">
          <Icon name="shield" size={22} />
        </span>
        <h3>No installed apps were found</h3>
        <p>Apps that StackOps installs are listed here, each with what VirusTotal makes of it.</p>
      </div>
    );
  const [tone, title, body] = headline(apps, lists);
  const checked = apps.some(app => app.verdict !== "unchecked");
  const [runState, runTone] = latest ? RUN_STATES[latest.status] : [];
  const chips = FILTERS.filter(([id]) => id === "all" || lists[id].length > 0);
  const partial = !scanning && lists.scan.length > 0 && lists.scan.length < apps.length;
  return (
    <>
      {accounts.problem && !checked ? (
        <Setup starter={starter} apps={apps.length} problem={accounts.problem} />
      ) : (
        <StandingCard
          tone={tone}
          title={title}
          body={body}
          standing={{ flagged: lists.flagged.length, review: lists.review.length, clean: lists.clean.length, total: apps.length }}
          settled={scanning}
          facts={
            <>
              {scanning ? (
                <span className="fact">
                  <i className="ring" />A scan is running
                </span>
              ) : (
                latest && (
                  <a className="fact posture-last" href={`${SCANS_HASH}/${latest.run_id}`} title="Open the latest scan">
                    <Icon name="clock" size={13} />
                    Last scan {relativeTime(latest.started_at)}
                    {latest.status !== "completed" && <span className={`pill ${runTone}`}>{runState}</span>}
                  </a>
                )
              )}
              {accounts.problem && <span className="pill warn">New scans need a VirusTotal key</span>}
            </>
          }
          actions={
            accounts.problem ? (
              <Button primary glyph="lock" onClick={starter.addKey}>
                Add a VirusTotal key
              </Button>
            ) : (
              partial && (
                <Button glyph="shield" onClick={() => starter.apps(lists.scan.map(app => app.name))}>
                  Scan the {lists.scan.length} that need it
                </Button>
              )
            )
          }
        />
      )}
      <section className={`panel${loading ? " loading" : ""}${scanning ? " quiet" : ""}`}>
        <header className="panel-head">
          <h2>Installed apps</h2>
          <span className="count">{apps.length}</span>
          <span className="spacer" />
          <Search label="Filter apps" text={text} change={setText} />
          <button type="button" className="icon-btn" title="Read the apps again" aria-label="Refresh" onClick={refresh}>
            <Icon name="refresh" />
          </button>
        </header>
        <div className="panel-body">
          <div className="stack">
            {chips.length > 2 && (
              <div className="chip-row">
                {chips.map(([id, label, dot]) => (
                  <button className="chip-button" type="button" key={id} data-id={id} aria-pressed={shown === id} onClick={() => setFilter(id)}>
                    {dot && <i className={`scan-dot ${dot}`} />}
                    <span>{label}</span>
                    <b>{lists[id].length}</b>
                  </button>
                ))}
              </div>
            )}
            {found.length ? (
              <TargetGroups
                activity={activity}
                starter={accounts.problem ? undefined : starter}
                targets={found}
                overview
                unfolded={shown !== "all" || !!term}
              />
            ) : (
              <div className="notice">
                <span className="notice-glyph">
                  <Icon name="search" size={22} />
                </span>
                <h3>No app matches that</h3>
                <p>Try another word, or clear the box to see every app.</p>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

export default function Posture({ activity, starter, status }: Props) {
  const section = useRef<HTMLDivElement>(null);
  const scanning = useScanning(activity);
  const { data, error, loading, refresh } = status;
  const update = useEffectEvent(() => {
    if (!loading) refresh();
  });
  useEffect(() => {
    if (scanning && section.current) return watchWhileVisible(section.current, update, REFRESH_MILLISECONDS);
  }, [scanning]);
  return (
    <div ref={section} className="security-section">
      {error ? (
        <Failed
          title="The apps didn't load"
          plain="StackOps could not read the installed apps and their saved scan results."
          error={error}
          retry={refresh}
        />
      ) : data ? (
        <Overview activity={activity} starter={starter} data={data} scanning={scanning} loading={loading} refresh={refresh} />
      ) : (
        <>
          <div className="skeleton posture-wait" />
          {[0, 1, 2].map(index => (
            <div key={index} className="skeleton row" />
          ))}
        </>
      )}
    </div>
  );
}
