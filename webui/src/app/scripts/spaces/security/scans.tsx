import { useLayoutEffect, useRef } from "react";
import type { ScanOverviewRunSummary } from "../../../../api/contracts";
import { Icon } from "../../../../scripts/dom";
import { Tile } from "../../cards";
import { Button } from "../../controls";
import { LiveCommand } from "../../LiveCommand";
import type { LiveHooks } from "../../live_panel";
import { rise } from "../../motion";
import { plural } from "../../words";
import type { ScanStarter } from "./scan_start";
import { countsLine, RUN_STATES, runTiming, SCANS_HASH, scopeTitle } from "./words";

const SCOPE_GLYPHS = { all: "shield", apps: "apps", path: "report" };
const STATE_HUES = { good: 155, warn: 35, bad: 345, accent: 252, "": 220 };
const HISTORY_LIMIT = 20;
const OPTIONS = { title: "Scan history", path: "devops security history", extra: ["--json"], locked: ["format_type", "records_dir"] };

function count(runs: ScanOverviewRunSummary[], { options }: LiveHooks) {
  const full = runs.length === Number(options.get("limit") ?? HISTORY_LIMIT);
  return runs.length === 0 ? "" : full ? `the latest ${plural(runs.length, "scan")}` : plural(runs.length, "scan");
}

function RunList({ runs, starter }: { runs: ScanOverviewRunSummary[]; starter: ScanStarter }) {
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    if (list.current) rise(list.current);
  }, [runs]);
  if (!runs.length)
    return (
      <div className="notice">
        <span className="notice-glyph">
          <Icon name="clock" size={22} />
        </span>
        <h3>No scans yet</h3>
        <p>Every scan is kept here with what it found, so you can come back to it.</p>
        <Button primary glyph="shield" onClick={starter.everything}>
          Scan every app
        </Button>
      </div>
    );
  return (
    <ul className="session-list" ref={list}>
      {runs.map(run => {
        const [label, tone] = RUN_STATES[run.status];
        return (
          <li key={run.run_id}>
            <a className="session-row scan-run" href={`${SCANS_HASH}/${run.run_id}`} title="Open this scan">
              <Tile icon={SCOPE_GLYPHS[run.scope]} hue={STATE_HUES[tone]} size={40} />
              <div className="session-text">
                <strong>{scopeTitle(run)}</strong>
                <span className="dim">{runTiming(run)}</span>
              </div>
              <span className="dim scan-counts">
                {plural(run.targets, "file")} · {countsLine(run.counts)}
              </span>
              <span className={`pill ${tone}`}>{label}</span>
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

export default function Scans({ starter }: { starter: ScanStarter }) {
  return (
    <div className="security-section">
      <LiveCommand options={OPTIONS} count={count}>
        {runs => <RunList runs={runs} starter={starter} />}
      </LiveCommand>
    </div>
  );
}
