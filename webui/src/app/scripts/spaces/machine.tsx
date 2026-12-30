import { lazy } from "react";
import type { DesktopStatus, MachineSpecs } from "../../../api/contracts";
import { request, state } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import { LinkCard, Tile, ToolCard } from "../cards";
import { Button } from "../controls";
import { CLEANUP_HASH } from "../disk_cleanup_words";
import { pageLoaders } from "../features";
import { Parts, type PageProps } from "../Panel";
import { ReadPanel, useReading } from "../ReadPanel";

const CARE_TOOLS = [
  "utils machine kill-process",
  "utils machine autostart",
  "devops routines status",
  "utils machine list-devices",
  "utils machine mount",
  "cloud mount",
  "utils machine window",
  "utils machine environment",
  "devops self update",
];
const DiskCleanup = lazy(() => import("../disk_cleanup").then(m => ({ default: m.DiskCleanup })));
const Terminal = lazy(() => import("./machine/terminal").then(m => ({ default: m.Terminal })));
const Desktop = lazy(() => import("./machine/desktop").then(m => ({ default: m.Desktop })));
const loaders = {
  ...pageLoaders("machine"),
};
const readDesktop = (signal: AbortSignal) => request<DesktopStatus>("GET", "/api/machine/desktop/status", undefined, signal);

function MachineOverview({ context: { activity, tools } }: Pick<PageProps, "context">) {
  const desktop = useReading(readDesktop);
  return (
    <div>
      <header className="view-head">
        <div className="view-title">
          <h1>Machine</h1>
          <p>What this computer is, what runs on it, and how to keep it tidy.</p>
        </div>
        <div className="view-actions">
          {desktop?.has_desktop && (
            <Button glyph="monitor" title={desktop.summary} onClick={() => (location.hash = "#/machine/desktop/connect")}>
              Desktop
            </Button>
          )}
          <Button glyph="terminal" onClick={() => (location.hash = "#/machine/terminal/new")}>
            Terminal
          </Button>
          {agentButton(activity, PLACES.machine)}
          {state.nodes.has("utils machine kill-process") && (
            <Button glyph="stop" onClick={() => tools.open("utils machine kill-process")}>
              Stop a process
            </Button>
          )}
          <Button glyph="trash" primary onClick={() => (location.hash = CLEANUP_HASH)}>
            Free up disk space
          </Button>
        </div>
      </header>
      <section className="block">
        <div className="section-head">
          <h2>Look after it</h2>
        </div>
        <div className="tool-grid">
          <LinkCard
            href={CLEANUP_HASH}
            emoji="🧹"
            name="utils machine clean-drive"
            title="Free up disk space"
            blurb="See what is taking up room, choose what goes, and clean it."
          />
          {CARE_TOOLS.map(path => {
            const node = state.nodes.get(path);
            return node && <ToolCard key={path} tools={tools} node={node} />;
          })}
        </div>
      </section>
      <ReadPanel<MachineSpecs> path="utils machine specs" title="About this machine" count={data => data.hostname}>
        {data => {
          const facts = [
            ["Name", data.hostname, "cpu", 252],
            ["System", data.distro || data.system, "layers", 200],
            ["Processor", [data.machine, data.processor].filter(Boolean).join(" · "), "bolt", 30],
            ["Signed in as", data.user, "bot", 150],
            ["Python", data.python_version, "code", 290],
            ["Home folder", data.home_dir, "folder", 330],
          ] as const;
          return (
            <div className="spec-grid">
              {facts.map(([label, value, glyph, hue]) => (
                <article key={label} className="spec-card lit">
                  <Tile icon={glyph} hue={hue} size={38} />
                  <span className="stat-label">{label}</span>
                  <strong>{value || "—"}</strong>
                </article>
              ))}
            </div>
          );
        }}
      </ReadPanel>
    </div>
  );
}

export function Machine(props: PageProps) {
  if (props.rest[0] === "cleanup")
    return (
      <section className="view">
        <div className="cleanup">
          <DiskCleanup activity={props.context.activity} />
        </div>
      </section>
    );
  if (props.rest[0] === "terminal")
    return (
      <section className="view">
        <Terminal context={props.context} rest={props.rest.slice(1)} />
      </section>
    );
  if (props.rest[0] === "desktop")
    return (
      <section className="view">
        <Desktop context={props.context} rest={props.rest.slice(1)} />
      </section>
    );
  return (
    <Parts {...props} loaders={loaders}>
      <MachineOverview context={props.context} />
    </Parts>
  );
}
