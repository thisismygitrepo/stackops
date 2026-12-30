import "../../styles/security.css";
import "../../styles/security_tools.css";
import { lazy, useLayoutEffect, useMemo, useRef } from "react";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import { Button, Segments } from "../controls";
import type { PageProps } from "../Panel";
import { createScanStarter } from "./security/scan_start";
import { ToolCards } from "./security/tool_cards";
import { SCANS_HASH } from "./security/words";

const SECTIONS = [
  ["overview", "This machine"],
  ["scans", "Scans"],
] as const;
const Posture = lazy(() => import("./security/posture"));
const Scans = lazy(() => import("./security/scans"));
const ScanDetail = lazy(() => import("./security/scan_detail"));

export function Security({ context, rest }: PageProps) {
  const view = useRef<HTMLElement>(null);
  const starter = useMemo(() => createScanStarter(context), [context]);
  const ask = useMemo(() => agentButton(context.activity, PLACES.security), [context.activity]);
  const current = rest[0] === "scans" ? "scans" : "overview";
  useLayoutEffect(() => {
    view.current?.closest(".stage")?.scrollTo(0, 0);
  }, [current]);

  return (
    <section ref={view} className="view">
      <header className="view-head">
        <div className="view-title">
          <h1>Security</h1>
          <p>What VirusTotal's antivirus engines make of the apps installed here, and a record of every scan.</p>
        </div>
        <div className="view-actions">
          {ask}
          <Button glyph="report" onClick={starter.file}>
            Scan a file
          </Button>
          <Button glyph="shield" primary onClick={starter.everything}>
            Scan every app
          </Button>
        </div>
      </header>
      <div className="section-bar">
        <Segments
          options={SECTIONS}
          chosen={current}
          onPick={id => {
            location.hash = id === "overview" ? "#/security" : SCANS_HASH;
          }}
        />
      </div>
      {current === "overview" ? (
        <Posture activity={context.activity} starter={starter} />
      ) : rest[1] ? (
        <ScanDetail key={rest[1]} id={rest[1]} context={context} starter={starter} />
      ) : (
        <Scans starter={starter} />
      )}
      <ToolCards tools={context.tools} />
    </section>
  );
}
