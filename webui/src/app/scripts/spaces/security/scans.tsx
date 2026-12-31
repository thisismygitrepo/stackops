import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RunChoice } from "../../../../api/contracts";
import { Icon } from "../../../../scripts/dom";
import { on } from "../../../../scripts/state";
import { Tile } from "../../cards";
import type { AppContext } from "../../context";
import { Button, Search } from "../../controls";
import { rise } from "../../motion";
import { useRead } from "../../use_read";
import { plural } from "../../words";
import type { ScanStarter } from "./scan_start";
import { Failed } from "./standing";
import { readRuns } from "./tools_api";
import { useScanning } from "./use_scanning";
import { countsLine, RUN_STATES, runFinding, runTiming, runWords, SCANS_HASH, scopeTitle } from "./words";

const SCOPE_GLYPHS = { all: "shield", apps: "apps", path: "report" };
const STATE_HUES = { good: 155, warn: 35, bad: 345, accent: 252, "": 220 };
// The list opens with the latest scans and grows by this many; the box to find one comes once there is more than a screenful.
const PAGE = 20;
const SEARCH_FROM = 8;

type Props = Pick<AppContext, "activity"> & { starter: ScanStarter; scannable: boolean };

function RunList({ runs, running }: { runs: RunChoice[]; running: boolean }) {
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    if (list.current) rise(list.current);
  }, [runs]);
  return (
    <ul className="session-list" ref={list}>
      {runs.map((run, index) => {
        const [found, tone] = runFinding(run);
        const going = running && index === 0 && run.status === "running";
        const [ended, endedTone] = going ? (["Running", "accent"] as const) : RUN_STATES[run.status];
        // What was found says more than how the scan ended, so it colours the row; how it ended is added when it was not a plain finish.
        const told = found !== RUN_STATES[run.status][0];
        return (
          <li key={run.run_id}>
            <a className={`session-row scan-run ${told ? tone : ""}`} href={`${SCANS_HASH}/${run.run_id}`} title="Open this scan">
              <Tile icon={SCOPE_GLYPHS[run.scope]} hue={STATE_HUES[told ? tone : endedTone]} size={40} />
              <div className="session-text">
                <strong>{scopeTitle(run)}</strong>
                <span className="dim">{runTiming(run)}</span>
              </div>
              <span className="dim scan-counts">
                {plural(run.targets, "file")} · {countsLine(run.counts)}
              </span>
              {run.status !== "completed" && <span className={`pill ${endedTone}`}>{ended}</span>}
              {told && <span className={`pill ${tone}`}>{found}</span>}
              <span className="scan-go">
                <Icon name="chevron" size={14} />
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export default function Scans({ activity, starter, scannable }: Props) {
  const { data, error, loading, refresh } = useRead(readRuns);
  const running = useScanning(activity);
  const [text, setText] = useState("");
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => on("data-stale", refresh), [refresh]);
  const runs = data?.runs ?? [];
  const term = text.trim().toLowerCase();
  const found = term ? runs.filter(run => runWords(run).includes(term)) : runs;
  return (
    <div className="security-section">
      <section className={`panel${loading ? " loading" : ""}`}>
        <header className="panel-head">
          <h2>Scan history</h2>
          <span className="count">{runs.length > 0 && plural(runs.length, "scan")}</span>
          <span className="spacer" />
          {runs.length > SEARCH_FROM && <Search label="Find a scan by app, date or result" text={text} change={setText} />}
          <button type="button" className="icon-btn" title="Read the scans again" aria-label="Refresh" onClick={refresh}>
            <Icon name="refresh" />
          </button>
        </header>
        <div className="panel-body">
          {error ? (
            <Failed title="The scans didn't load" plain="StackOps could not read the saved scans." error={error.message} retry={refresh} />
          ) : !data ? (
            [0, 1, 2, 3].map(index => <div key={index} className="skeleton row" />)
          ) : !runs.length ? (
            <div className="notice">
              <span className="notice-glyph">
                <Icon name="clock" size={22} />
              </span>
              <h3>No scans yet</h3>
              <p>
                {scannable
                  ? "Every scan is kept here with what it found. The first one appears once you scan your apps."
                  : "Every scan is kept here with what it found. Scanning needs a VirusTotal key first, which is free."}
              </p>
              {!scannable && (
                <Button primary glyph="lock" onClick={starter.addKey}>
                  Add a VirusTotal key
                </Button>
              )}
            </div>
          ) : !found.length ? (
            <div className="notice">
              <span className="notice-glyph">
                <Icon name="search" size={22} />
              </span>
              <h3>No scan matches that</h3>
              <p>Try an app's name, a month, or a word such as flagged.</p>
            </div>
          ) : (
            <div className="stack">
              <RunList runs={found.slice(0, limit)} running={running && !term} />
              {found.length > limit && (
                <button className="btn small ghost scan-more" type="button" onClick={() => setLimit(limit + PAGE)}>
                  <Icon name="down" size={14} />
                  <span>Show {Math.min(PAGE, found.length - limit)} older</span>
                </button>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
