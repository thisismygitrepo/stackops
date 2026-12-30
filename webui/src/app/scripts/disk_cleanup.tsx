import "../styles/disk_cleanup.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Risk } from "../../api/contracts";
import { Icon, formatClock } from "../../scripts/dom";
import type { Activity } from "./activity";
import { agentButton } from "./agent_ask";
import { Button, Search, Segments } from "./controls";
import { confirmCleanup } from "./disk_cleanup_confirm";
import { CleanupList } from "./disk_cleanup_list";
import { changedOptions, defaultOptions, openCleanupOptions, type OptionChange } from "./disk_cleanup_options";
import { canPick, isMeasured, isQuiet, total } from "./disk_cleanup_rows";
import { runCleanup, type CleanupRun } from "./disk_cleanup_run";
import { createCleanupScanner, type Scanner, type Target } from "./disk_cleanup_scan";
import { CleanupBanner, CleanupSummary, CleanupTray } from "./disk_cleanup_summary";
import { RISKS, RISK_ORDER } from "./disk_cleanup_words";
import { recall, remember } from "./memory";
import { orRestart } from "./server_restart";
import { button, notice } from "./widgets";

const MEMORY_ID = "machine cleanup";
const ORDERS = [
  ["kind", "By kind"],
  ["size", "Biggest first"],
] as const;
const FILTERS: (Risk | "all")[] = ["all", ...RISK_ORDER];

export function DiskCleanup({ activity }: { activity: Activity }) {
  const [order, setOrder] = useState<"kind" | "size">(() => (recall(MEMORY_ID).get("order") === "size" ? "size" : "kind"));
  const [risk, setRisk] = useState<Risk | "all">("all");
  const [term, setTerm] = useState("");
  const [options] = useState(defaultOptions);
  const [targets, setTargets] = useState<Target[]>([]);
  const [decisions, setDecisions] = useState(new Map<string, boolean>());
  const [run, setRun] = useState<CleanupRun>();
  const [starting, setStarting] = useState(false);
  const current = useRef<string | null>(null);
  const header = useRef<HTMLElement>(null);
  const [scanner] = useState<Scanner>(() => createCleanupScanner(() => setTargets([...scanner.targets.values()])));
  const scan = useCallback(() => scanner.start({ categories: options.categories, searchRoots: options.roots }), [scanner, options]);
  useEffect(() => {
    void scan();
    return scanner.stop;
  }, [scan, scanner]);
  const progress = useMemo(() => scanner.progress(), [scanner, targets]);
  const failure = scanner.failure();
  const locked = starting || Boolean(run && run.phase !== "done");
  const ask = useMemo(() => agentButton(activity, { commands: ["utils machine clean-drive"] }), [activity]);
  const ready = targets.filter(isMeasured);
  const listed = targets.filter(target => !isQuiet(target));
  const chosen = targets.filter(
    target =>
      canPick(target) &&
      (decisions.get(target.key) ??
        (isMeasured(target) && RISKS[target.risk].rank <= RISKS[options.level].rank && (options.admin || !target.requires_root))),
  );
  const picked = new Set(chosen.map(target => target.key));
  const bytes = total(chosen);
  const changes = changedOptions(options);

  const setMany = useCallback((keys: string[], on: boolean) => {
    setDecisions(previous => {
      const next = new Map(previous);
      for (const key of keys) next.set(key, on);
      return next;
    });
  }, []);

  function optionsChanged(change: OptionChange) {
    if (change === "categories") scanner.setCategories(options.categories);
    else if (change === "roots") scanner.setRoots(options.roots);
    else setDecisions(new Map());
  }

  function dismiss() {
    if (run && run.phase !== "done") {
      setMany(run.keys, false);
      scanner.remeasure(run.keys);
    }
    current.current = null;
    setRun(undefined);
  }

  async function clean() {
    if (!chosen.length || locked) return;
    const items = chosen.sort((left, right) => right.bytes - left.bytes);
    const roots = [...options.roots];
    const question = agentButton(
      activity,
      {
        title: "Confirm cleanup",
        commands: ["utils machine clean-drive"],
        notes: [`About to be emptied for good: ${items.map(target => target.title).join(", ")}.`],
        ideas: ["Is it safe to remove these?"],
      },
      { small: true },
    );
    if (!(await confirmCleanup({ items, bytes, ask: question }))) return;
    setStarting(true);
    try {
      await runCleanup({
        activity,
        scanner,
        items,
        roots,
        onPhase(next) {
          if (next.phase === "cleaning") {
            setStarting(false);
            current.current = next.id;
          }
          if (current.current !== next.id) return;
          if (next.phase === "checking") setMany(next.keys, false);
          setRun(next);
          if (next.phase !== "checking") header.current?.closest(".stage")?.scrollTo({ top: 0, behavior: "smooth" });
        },
      });
    } finally {
      setStarting(false);
    }
  }

  return (
    <>
      <header className="view-head" ref={header}>
        <div className="view-title">
          <a className="part-back" href="#/machine" title="Back to Machine">
            <Icon name="back" size={18} />
            <span>Machine</span>
          </a>
          <h1>Free up disk space</h1>
          <p>See what is taking up room, tick what you can live without, and remove it in one go. Nothing is deleted until you confirm.</p>
        </div>
        <div className="view-actions">
          <span className="cleanup-stamp">
            {!progress.busy && progress.measuredAt > 0 && !failure && `Measured at ${formatClock(progress.measuredAt / 1000)}`}
          </span>
          {ask}
          <button
            className="btn tune"
            type="button"
            title="What to look at and what to tick for you"
            disabled={locked || progress.loading}
            onClick={({ currentTarget }) => {
              if (!currentTarget.classList.contains("open")) openCleanupOptions(currentTarget, { options, onChange: optionsChanged });
            }}
          >
            <Icon name="sliders" />
            <span>Options</span>
            <b hidden={!changes}>{changes}</b>
          </button>
          <Button glyph="refresh" disabled={progress.busy || locked} onClick={scan}>
            Scan again
          </Button>
        </div>
      </header>
      {run && <CleanupBanner run={run} onReveal={() => activity.reveal(run.id)} onDismiss={dismiss} />}
      {failure ? (
        notice({
          glyph: "alert",
          tone: "bad",
          title: "The scan could not start",
          body: failure,
          action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: scan })),
        })
      ) : (
        <>
          <CleanupSummary
            scan={progress}
            drive={scanner.disk()}
            found={total(ready)}
            safe={total(ready.filter(target => target.risk === "safe"))}
            places={ready.length}
            picked={bytes}
          />
          <div className="cleanup-tools">
            <div className="chip-row">
              {FILTERS.map(id => (
                <button
                  key={id}
                  type="button"
                  className="chip-button"
                  aria-pressed={risk === id}
                  title={id === "all" ? undefined : RISKS[id].hint}
                  onClick={() => setRisk(id)}
                >
                  <span>{id === "all" ? "Everything" : RISKS[id].label}</span>
                  <b>{id === "all" ? listed.length : listed.filter(target => target.risk === id).length}</b>
                </button>
              ))}
            </div>
            <span className="spacer" />
            <Segments
              options={ORDERS}
              chosen={order}
              onPick={next => {
                setOrder(next);
                remember(MEMORY_ID, new Map([["order", next]]));
              }}
            />
            <Search label="Find a place" text={term} change={setTerm} />
          </div>
          <CleanupList
            targets={targets}
            loading={progress.loading}
            picked={picked}
            locked={locked}
            ranked={order === "size"}
            risk={risk}
            term={term}
            setMany={setMany}
            retry={scanner.retry}
            clearFilters={() => {
              setRisk("all");
              setTerm("");
            }}
          />
          {!progress.loading && targets.length > 0 && !locked && (
            <CleanupTray
              count={chosen.length}
              bytes={bytes}
              unsure={chosen.some(target => !isMeasured(target) || !target.sized || target.estimateKind === "at_least")}
              onClear={() => setMany([...picked], false)}
              onClean={clean}
            />
          )}
        </>
      )}
    </>
  );
}
