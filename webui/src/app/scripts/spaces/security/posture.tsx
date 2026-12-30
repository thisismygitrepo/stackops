import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { InstalledAppView } from "../../../../api/contracts";
import { Icon } from "../../../../scripts/dom";
import type { AppContext } from "../../context";
import { Button, Search } from "../../controls";
import { watchWhileVisible } from "../../data";
import { plural, relativeTime } from "../../words";
import { usePanelQuery } from "../query_panel";
import { TargetGroups } from "./app_rows";
import { PostureRing } from "./posture_ring";
import type { ScanStarter, ScanStatus } from "./scan_start";
import { groupOf, needsScan, RUN_STATES, SCAN_COMMAND, SCANS_HASH, STATUS_QUERY } from "./words";

const REFRESH_MILLISECONDS = 10_000;
const FILTERS = [
  ["all", "Everything"],
  ["attention", "Flagged"],
  ["scan", "To scan"],
  ["clean", "Clean"],
] as const;
type Filter = (typeof FILTERS)[number][0];
type Props = Pick<AppContext, "activity"> & { starter: ScanStarter };

function headline(apps: InstalledAppView[], flagged: number, review: number, toScan: number) {
  const checked = apps.filter(app => app.verdict !== "unchecked").length;
  if (flagged > 0)
    return [
      "bad",
      `${plural(flagged, "app")} flagged`,
      "More than a few antivirus engines report a problem. Open each one to see which engines, and what they found.",
    ];
  if (review > 0)
    return [
      "warn",
      `${plural(review, "app")} worth a look`,
      "Only one or two engines flagged them, which is often a false alarm. Open each one to see what was found.",
    ];
  if (checked === 0)
    return [
      "",
      "Nothing has been checked yet",
      "A scan asks VirusTotal's antivirus engines about every app installed here, and keeps their answers.",
    ];
  if (toScan > 0)
    return [
      "",
      `Nothing flagged, ${plural(toScan, "app")} left to scan`,
      "Those were never checked, were changed after their check, or could not be checked.",
    ];
  return ["good", "Everything is clean", `All ${plural(apps.length, "installed app")} passed their latest check.`];
}

function Overview({ activity, starter, data, scanning }: Props & { data: ScanStatus; scanning: boolean }) {
  const { apps, accounts, latest_run: latest } = data;
  const [filter, setFilter] = useState<Filter>("all");
  const [text, setText] = useState("");
  const term = text.trim().toLowerCase();
  const { lists, flagged, review } = useMemo(() => {
    const groups = Object.groupBy(apps, groupOf);
    const flagged = groups.flagged ?? [];
    const review = groups.review ?? [];
    return {
      lists: { all: apps, attention: [...flagged, ...review], scan: apps.filter(needsScan), clean: groups.clean ?? [] },
      flagged: flagged.length,
      review: review.length,
    };
  }, [apps]);
  const found = useMemo(
    () => (term ? lists[filter].filter(app => `${app.name} ${app.path}`.toLowerCase().includes(term)) : lists[filter]),
    [filter, lists, term],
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
  const toScan = lists.scan.length;
  const [tone, title, body] = headline(apps, flagged, review, toScan);
  const [runState, runTone] = latest ? RUN_STATES[latest.status] : [];
  return (
    <div className="stack">
      <div className={`posture ${tone}`}>
        <PostureRing clean={lists.clean.length} review={review} flagged={flagged} total={apps.length} tone={tone} settled={scanning} />
        <div className="posture-text">
          <h3>{title}</h3>
          <p>{body}</p>
          <div className="project-facts">
            {accounts.problem ? (
              <span className="pill warn">Scans cannot run yet</span>
            ) : (
              <span className="fact">
                <Icon name="check" size={13} />
                {plural(accounts.count, "VirusTotal account")} ready
              </span>
            )}
            {latest ? (
              <a className="fact posture-last" href={`${SCANS_HASH}/${latest.run_id}`} title="Open the latest scan">
                <Icon name="clock" size={13} />
                Last scan {relativeTime(latest.started_at)}
                <span className={`pill ${runTone}`}>{runState}</span>
              </a>
            ) : (
              <span className="fact">
                <Icon name="clock" size={13} />
                No scan has run yet
              </span>
            )}
          </div>
          {accounts.problem && (
            <p className="dim">
              {accounts.problem} {starter.keyEntry}
            </p>
          )}
        </div>
        <div className="posture-actions">
          {accounts.problem ? (
            <Button primary glyph="lock" onClick={starter.addKey}>
              Add a VirusTotal key
            </Button>
          ) : (
            toScan > 0 &&
            toScan < apps.length && (
              <Button primary glyph="shield" onClick={() => starter.apps(lists.scan.map(app => app.name))}>
                Scan the {toScan} that need it
              </Button>
            )
          )}
        </div>
      </div>
      <div className="scan-filter">
        <div className="chip-row">
          {FILTERS.map(([id, label]) => (
            <button className="chip-button" type="button" key={id} data-id={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
              <span>{label}</span>
              <b>{lists[id].length}</b>
            </button>
          ))}
        </div>
        <Search label="Filter apps" text={text} change={setText} />
      </div>
      {found.length ? (
        <TargetGroups activity={activity} starter={starter} targets={found} overview unfolded={filter !== "all" || !!term} />
      ) : (
        <div className="notice">
          <span className="notice-glyph">
            <Icon name="search" size={22} />
          </span>
          <h3>Nothing here</h3>
          <p>{term ? "No app matches that. Try another word." : "No app is in this group right now."}</p>
        </div>
      )}
    </div>
  );
}

export default function Posture({ activity, starter }: Props) {
  const panel = useRef<HTMLElement>(null);
  const scanning = useSyncExternalStore(activity.subscribe, () =>
    activity
      .getSnapshot()
      .visible.some(({ summary }) => summary.exit_code === null && SCAN_COMMAND.every((word, index) => summary.arguments[index] === word)),
  );
  const { data, error, loading, refresh } = usePanelQuery<ScanStatus>(STATUS_QUERY);
  const update = useEffectEvent(() => {
    if (!loading) refresh();
  });
  useEffect(() => {
    if (scanning && panel.current) return watchWhileVisible(panel.current, update, REFRESH_MILLISECONDS);
  }, [scanning]);
  const checked = data?.apps.filter(app => groupOf(app) !== "unchecked").length;
  return (
    <div className="security-section">
      <section ref={panel} className={`panel${loading ? " loading" : ""}${scanning ? " quiet" : ""}`}>
        <header className="panel-head">
          <h2>This machine</h2>
          <span className="count">{data && data.apps.length > 0 && `${plural(data.apps.length, "installed app")} · ${checked} checked`}</span>
          <span className="spacer" />
          <button type="button" className="icon-btn" title="Refresh this machine" aria-label="Refresh this machine" onClick={refresh}>
            <Icon name="refresh" />
          </button>
        </header>
        <div className="panel-body">
          {error ? (
            <div className="notice bad">
              <span className="notice-glyph">
                <Icon name="alert" size={22} />
              </span>
              <h3>This didn't load</h3>
              <p>{error}</p>
              <Button small glyph="refresh" onClick={refresh}>
                Try again
              </Button>
            </div>
          ) : data ? (
            <Overview activity={activity} starter={starter} data={data} scanning={scanning} />
          ) : (
            [0, 1, 2].map(index => <div key={index} className="skeleton row" />)
          )}
        </div>
      </section>
    </div>
  );
}
