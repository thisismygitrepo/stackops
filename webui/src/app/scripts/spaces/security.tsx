import "../../styles/security.css";
import "../../styles/security_tools.css";
import { lazy, useLayoutEffect, useMemo, useRef } from "react";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import { Button, Segments } from "../controls";
import type { PageProps } from "../Panel";
import { usePanelQuery } from "./query_panel";
import { createScanStarter, type ScanStatus } from "./security/scan_start";
import { ToolCards } from "./security/tool_cards";
import { useScanning } from "./security/use_scanning";
import { SCANS_HASH, STATUS_QUERY, TOOLS_HASH } from "./security/words";

const SECTIONS = [
  ["overview", "This machine"],
  ["scans", "Scans"],
  ["tools", "Tools"],
] as const;
const HASHES = { overview: "#/security", scans: SCANS_HASH, tools: TOOLS_HASH };
const Posture = lazy(() => import("./security/posture"));
const Scans = lazy(() => import("./security/scans"));
const ScanDetail = lazy(() => import("./security/scan_detail"));

export function Security({ context, rest }: PageProps) {
  const view = useRef<HTMLElement>(null);
  const starter = useMemo(() => createScanStarter(context), [context]);
  const ask = useMemo(() => agentButton(context.activity, PLACES.security), [context.activity]);
  const status = usePanelQuery<ScanStatus>(STATUS_QUERY);
  const scanning = useScanning(context.activity);
  const current = rest[0] === "scans" || rest[0] === "tools" ? rest[0] : "overview";
  useLayoutEffect(() => {
    view.current?.closest(".stage")?.scrollTo(0, 0);
  }, [current]);

  return (
    <section ref={view} className="view">
      <header className="view-head">
        <div className="view-title">
          <h1>Security</h1>
          <p>Whether the apps installed here are safe, as VirusTotal's antivirus engines see them.</p>
        </div>
        <div className="view-actions">
          {ask}
          {/* Without a key nothing can be scanned: the page then leads with adding one, and this button comes once it is in. */}
          {!status.error && !status.data?.accounts.problem && (
            <Button glyph="shield" primary disabled={scanning} title={scanning ? "A scan is running" : undefined} onClick={() => starter.everything()}>
              Scan every app
            </Button>
          )}
        </div>
      </header>
      <div className="section-bar">
        <Segments
          options={SECTIONS}
          chosen={current}
          onPick={id => {
            location.hash = HASHES[id];
          }}
        />
      </div>
      {current === "overview" ? (
        <Posture activity={context.activity} starter={starter} status={status} />
      ) : current === "tools" ? (
        <ToolCards tools={context.tools} starter={starter} />
      ) : rest[1] ? (
        <ScanDetail key={rest[1]} id={rest[1]} context={context} starter={starter} />
      ) : (
        <Scans activity={context.activity} starter={starter} scannable={!status.data?.accounts.problem} />
      )}
    </section>
  );
}
