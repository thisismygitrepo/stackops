import "../../styles/machine_overview.css";
import { Fragment, lazy } from "react";
import type { DesktopStatus, StartupCount } from "../../../api/contracts";
import { Icon } from "../../../scripts/dom";
import { request } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import { CLEANUP_HASH } from "../disk_cleanup_words";
import { pageLoaders } from "../features";
import { Parts, type PageProps } from "../Panel";
import { useReading } from "../ReadPanel";
import { refreshButton } from "../space_kit";
import { callout } from "../widgets";
import { issuesOf } from "./machine/overview/health";
import { AboutPanel, ActivityPanel, type Door, StoragePanel } from "./machine/overview/panels";
import { useMachineReading } from "./machine/overview/reading";

// Every view of this area, under the panel whose figures it goes deeper into.
const ABOUT: Door[] = [
  { href: "#/machine/terminal", emoji: "⌨️", title: "Terminal", blurb: "A shell on this machine, here in the browser" },
  { tool: "utils machine environment", blurb: "Its variables, and where it looks for programs" },
  { tool: "devops self update", blurb: "What is installed and what is newer" },
];
const DESKTOP: Door = { href: "#/machine/desktop", emoji: "🖥️", title: "Desktop", blurb: "See or control this machine's screen" };
const STORAGE: Door[] = [
  { tool: "utils machine list-devices", blurb: "Every disk, how full it is and where it is mounted" },
  { href: CLEANUP_HASH, emoji: "🧹", title: "Free up disk space", blurb: "See what takes up room and remove it" },
  { tool: "utils machine mount", blurb: "Make the files on a disk reachable" },
  { tool: "cloud mount", blurb: "Use a cloud account as a folder" },
];
const ACTIVITY: Door[] = [
  { tool: "utils machine kill-process", blurb: "What is running, and stop what you do not need" },
  { tool: "utils machine autostart", blurb: "What starts with the computer and at sign-in" },
  { tool: "devops routines status", blurb: "Prompts, scripts and layouts on a schedule" },
  { tool: "utils machine window", blurb: "Every open window, by app and screen" },
];
const DiskCleanup = lazy(() => import("../disk_cleanup").then(m => ({ default: m.DiskCleanup })));
const Terminal = lazy(() => import("./machine/terminal").then(m => ({ default: m.Terminal })));
const Desktop = lazy(() => import("./machine/desktop").then(m => ({ default: m.Desktop })));
const loaders = {
  ...pageLoaders("machine"),
};
const readDesktop = (signal: AbortSignal) => request<DesktopStatus>("GET", "/api/machine/desktop/status", undefined, signal);
const readStartup = (signal: AbortSignal) => request<StartupCount>("GET", "/api/machine/autostart/count", undefined, signal);

// The Machine page: what this computer is, how full and how busy it is, and whether anything is wrong, read in one look. The views of the
// area hang off the panel they belong to.
function MachineOverview({ context: { activity, tools } }: Pick<PageProps, "context">) {
  const desktop = useReading(readDesktop);
  const startup = useReading(readStartup);
  const { specs, storage, busy, loading, refresh } = useMachineReading();
  const issues = issuesOf(storage.data, busy.data);
  const complete = Boolean(storage.data && busy.data && busy.data.machine.cpu !== null);
  const shared = { tools, retry: refresh };
  return (
    <div className="mach">
      <header className="view-head">
        <div className="view-title">
          <h1>Machine</h1>
          <p>How full and how busy this computer is, and the tools that look after it.</p>
        </div>
        <div className="view-actions">
          {issues.length > 0 ? (
            <span className="mach-state warn">
              <Icon name="alert" size={15} />
              {issues.length === 1 ? "One thing needs a look" : `${issues.length} things need a look`}
            </span>
          ) : (
            complete && (
              <span className="mach-state good">
                <Icon name="check" size={15} />
                Nothing needs attention
              </span>
            )
          )}
          {agentButton(activity, PLACES.machine)}
          {refreshButton(refresh)}
        </div>
      </header>
      {issues.length > 0 && (
        <div className="mach-issues">
          {issues.map(issue => (
            <Fragment key={issue.title}>{callout(issue)}</Fragment>
          ))}
        </div>
      )}
      <div className={loading ? "mach-panels loading" : "mach-panels"}>
        <AboutPanel specs={specs} model={busy.data} doors={desktop?.has_desktop ? [...ABOUT, DESKTOP] : ABOUT} {...shared} />
        <StoragePanel storage={storage} doors={STORAGE} {...shared} />
        <ActivityPanel busy={busy} startup={startup} doors={ACTIVITY} {...shared} />
      </div>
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
