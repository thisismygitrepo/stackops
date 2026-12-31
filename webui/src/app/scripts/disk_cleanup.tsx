import "../styles/disk_cleanup.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Risk } from "../../api/contracts";
import { Icon } from "../../scripts/dom";
import type { Activity } from "./activity";
import { agentButton } from "./agent_ask";
import { Search, Segments } from "./controls";
import { confirmCleanup } from "./disk_cleanup_confirm";
import { CleanupList } from "./disk_cleanup_list";
import { changedOptions, defaultOptions, openCleanupOptions, type OptionChange } from "./disk_cleanup_options";
import { canPick, isMeasured, isQuiet, total } from "./disk_cleanup_rows";
import { runCleanup, type CleanupRun } from "./disk_cleanup_run";
import { createCleanupScanner, type Scanner, type Target } from "./disk_cleanup_scan";
import { CleanupBanner, CleanupSummary, CleanupTray } from "./disk_cleanup_summary";
import { RISKS, RISK_ORDER } from "./disk_cleanup_words";
import { recall, remember } from "./memory";
import { backLink } from "./space_kit";
import { failureNotice } from "./spaces/machine/failure";
import { button } from "./widgets";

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
  // Nothing is ticked on arrival: what goes is the person's to say. The safe places can be ticked in one press.
  const chosen = targets.filter(target => canPick(target) && decisions.get(target.key) === true);
  const picked = new Set(chosen.map(target => target.key));
  const safeLeft = ready.filter(target => target.risk === "safe" && !picked.has(target.key));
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
    else scanner.setRoots(options.roots);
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
          {backLink("#/machine", "Machine")}
          <h1>Free up disk space</h1>
          <p>See what is taking up room, tick what you can live without, and remove it in one go. Nothing is deleted until you confirm.</p>
        </div>
        <div className="view-actions">
          {ask}
          {button({ glyph: "refresh", title: "Measure everything again", "aria-label": "Scan again", disabled: progress.busy || locked, onclick: scan })}
          <button
            className="btn tune"
            type="button"
            title="Which kinds of places to look at, and where to search for project folders"
            disabled={locked || progress.loading}
            onClick={({ currentTarget }) => {
              if (!currentTarget.classList.contains("open")) openCleanupOptions(currentTarget, { options, onChange: optionsChanged });
            }}
          >
            <Icon name="sliders" />
            <span>Options</span>
            <b hidden={!changes}>{changes}</b>
          </button>
        </div>
      </header>
      {run && <CleanupBanner run={run} onReveal={() => activity.reveal(run.id)} onDismiss={dismiss} />}
      {failure ? (
        failureNotice({ title: "The scan could not start", plain: "The list of places to look at could not be read.", error: failure, retry: scan })
      ) : (
        <>
          <CleanupSummary
            scan={progress}
            drive={scanner.disk()}
            found={total(ready)}
            safe={total(ready.filter(target => target.risk === "safe"))}
            places={ready.length}
            picked={bytes}
            onTickSafe={safeLeft.length > 0 && !locked ? () => setMany(safeLeft.map(target => target.key), true) : undefined}
          />
          <div className="cleanup-tools">
            <div className="chip-row">
              {FILTERS.filter(id => id === "all" || id === risk || listed.some(target => target.risk === id)).map(id => (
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
          {chosen.length > 0 && !locked && (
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
