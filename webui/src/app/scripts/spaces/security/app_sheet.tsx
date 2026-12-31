import { useEffect, useMemo, useState } from "react";
import type { EngineView, RunView } from "../../../../api/contracts";
import { Icon } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import type { AppContext } from "../../context";
import { Button } from "../../controls";
import { query } from "../../data";
import { copyChip, pathChip } from "../../widgets";
import { plural, relativeTime } from "../../words";
import type { ScanStarter } from "./scan_start";
import { Failed } from "./standing";
import { Avatar, engineParts, Verdict } from "./verdict";
import { SCANS_HASH, VERDICTS, VIRUSTOTAL_FILE_ADDRESS, type Target } from "./words";

const SOURCES = { existing_report: "VirusTotal already knew this file", submitted_file: "Uploaded for analysis" };
const FLAG_TONES: Readonly<Record<string, string>> = { malicious: "bad", suspicious: "warn" };
const QUIET = ["harmless", "undetected"];
const EXPLAIN: Record<Target["verdict"], (target: Target) => string> = {
  flagged: target =>
    `${plural(target.flagged_engines, "engine")} of the ${target.verdict_engines} that gave a verdict flagged this file. That many is rarely a false alarm.`,
  review: target =>
    `${plural(target.flagged_engines, "engine")} of the ${target.verdict_engines} that gave a verdict flagged this file. A lone flag is often a false alarm; what each one found is listed below.`,
  clean: target => `None of the ${plural(target.verdict_engines, "antivirus engine")} that gave a verdict flagged this file.`,
  no_verdict: () => "VirusTotal answered, but no engine gave a verdict on this file.",
  failed: target => target.notes || "The check did not finish.",
  pending: () => "The scan has not reached this file yet.",
  not_scanned: () => "The scan ended before it reached this file.",
  unchecked: () => "This app has not been checked yet.",
};

type Engines = { target: Target; engines?: EngineView[] };
type TargetDetails = { target: Target; close(): void };
export type TargetActions = Pick<AppContext, "activity"> & { starter?: ScanStarter; engines?: EngineView[] };

function EngineResults({ target, engines }: Engines) {
  const [loaded, setLoaded] = useState<EngineView[]>();
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (engines || !target.run_id) return;
    let current = true;
    query<RunView>(["devops", "security", "report", "--run", target.run_id, "--json", target.name])
      .then(({ json }) => {
        if (!json) throw new Error("No engine results were returned.");
        if (current) setLoaded(json.engines);
      })
      .catch((error: unknown) => {
        if (current) setProblem(error instanceof Error ? error.message : String(error));
      });
    return () => {
      current = false;
    };
  }, [engines, target]);
  if (problem)
    return <Failed title="The engines' answers didn't load" plain="StackOps could not read what each engine said about this file." error={problem} />;
  const found = (engines ?? loaded)?.filter(engine => engine.target_id === target.target_id);
  if (!found) return [0, 1, 2].map(index => <div key={index} className="skeleton row" />);
  const flags = found.filter(engine => FLAG_TONES[engine.engine_category]);
  const quiet = found.filter(engine => QUIET.includes(engine.engine_category));
  const silent = found.filter(engine => !FLAG_TONES[engine.engine_category] && !QUIET.includes(engine.engine_category));
  return (
    <>
      {flags.length > 0 && (
        <h3 className="engine-title">
          Flagged by<b>{flags.length}</b>
        </h3>
      )}
      {flags.length > 0 && (
        <ul className="engine-flags">
          {flags.map(engine => (
            <li key={engine.engine_name}>
              <strong>{engine.engine_name}</strong>
              <code>{engine.engine_result ?? "no name given"}</code>
              <span className={`pill ${FLAG_TONES[engine.engine_category]}`}>{engine.engine_category}</span>
            </li>
          ))}
        </ul>
      )}
      {(
        [
          ["Found nothing", quiet],
          ["Gave no answer", silent],
        ] as const
      ).map(
        ([title, members]) =>
          members.length > 0 && (
            <details key={title} className="fold">
              <summary>
                <Icon name="chevron" size={13} />
                <span>{title}</span>
                <b>{members.length}</b>
              </summary>
              <div className="chip-row">
                {members.map(engine => (
                  <span className="pill" key={engine.engine_name}>
                    {engine.engine_name}
                    {members === silent && ` · ${engine.engine_category}`}
                  </span>
                ))}
              </div>
            </details>
          ),
      )}
    </>
  );
}

export function TargetSheet({ activity, target, close, engines, starter }: TargetDetails & TargetActions) {
  const ask = useMemo(
    () =>
      agentButton(activity, {
        title: target.name,
        commands: ["devops security report", "devops security scan"],
        about: "One file checked against VirusTotal's antivirus engines: the verdict, where the answer came from, and what each engine said.",
        notes: [
          `The file on screen is ${target.path}, with the verdict “${target.verdict}”.`,
          "A scan sends the file to VirusTotal and uses the account's quota, so do not start one unasked.",
        ],
        ideas: ["What does this result mean, and should I worry?"],
      }),
    [activity, target],
  );
  const path = useMemo(() => pathChip(target.path), [target.path]);
  const fingerprint = useMemo(() => target.sha256 && copyChip(target.sha256, `${target.sha256.slice(0, 16)}…`), [target.sha256]);
  const when = (value: string) => <span title={new Date(value).toLocaleString()}>{relativeTime(value)}</span>;
  return (
    <>
      <div className="sheet-body">
        <header className="app-detail-head scan-sheet-head">
          <Avatar name={target.name} size={64} />
          <div>
            <h1>{target.name}</h1>
            <p>{path}</p>
          </div>
        </header>
        <div className={`verdict-card ${VERDICTS[target.verdict][1]}`}>
          <div className="project-facts">
            <Verdict target={target} meter />
          </div>
          <p>{EXPLAIN[target.verdict](target)}</p>
          {target.total_engines > 0 && (
            <p className="engine-legend">
              {engineParts(target).map(
                ([tone, count, label]) =>
                  count > 0 && (
                    <span key={tone}>
                      <i className={tone} />
                      {count} {label}
                    </span>
                  ),
              )}
            </p>
          )}
          {target.changed_since && (
            <p className="verdict-caution">The file was written after this check, so the answer is about an earlier version of it. Scan it again.</p>
          )}
        </div>
        <dl className="facts">
          {target.version && (
            <>
              <dt>Version</dt>
              <dd>{target.version}</dd>
            </>
          )}
          {target.checked_at && (
            <>
              <dt>Checked</dt>
              <dd>{when(target.checked_at)}</dd>
            </>
          )}
          {target.analyzed_at && (
            <>
              <dt>Analysed by VirusTotal</dt>
              <dd>{when(target.analyzed_at)}</dd>
            </>
          )}
          {target.source && (
            <>
              <dt>Answer came from</dt>
              <dd>{SOURCES[target.source]}</dd>
            </>
          )}
          {fingerprint && (
            <>
              <dt>Fingerprint</dt>
              <dd>{fingerprint}</dd>
            </>
          )}
          {target.run_id && (
            <>
              <dt>Scan</dt>
              <dd>
                <a className="link" href={`${SCANS_HASH}/${target.run_id}`}>
                  Open the scan it was part of
                </a>
              </dd>
            </>
          )}
          {target.verdict !== "failed" && target.notes && (
            <>
              <dt>Notes</dt>
              <dd>{target.notes}</dd>
            </>
          )}
          {target.app_url && (
            <>
              <dt>Uploaded copy</dt>
              <dd>
                <a className="link" href={target.app_url} target="_blank" rel="noopener noreferrer">
                  Open in cloud storage
                </a>
              </dd>
            </>
          )}
        </dl>
        {target.total_engines > 0 && (
          <div className="stack">
            <EngineResults target={target} engines={engines} />
          </div>
        )}
      </div>
      <div className="sheet-foot">
        {ask}
        {target.sha256 && (
          <a
            className="btn plain"
            title="Opens this file's page on virustotal.com"
            href={`${VIRUSTOTAL_FILE_ADDRESS}${target.sha256}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="external" />
            <span>Open on VirusTotal</span>
          </a>
        )}
        <span className="spacer" />
        {starter && (
          <Button
            primary
            glyph="shield"
            onClick={() => {
              close();
              void starter.apps([target.name]);
            }}
          >
            {target.checked_at ? "Scan again" : "Scan now"}
          </Button>
        )}
      </div>
    </>
  );
}
