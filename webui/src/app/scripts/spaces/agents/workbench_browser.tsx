import { useState } from "react";
import type * as Wire from "../../../../api/contracts";
import { tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { useLivePanel } from "../../live_panel";
import { toolButton } from "../../space_kit";
import { avatar, button, copyChip, notice } from "../../widgets";
import { humanize, plural, relativeTime } from "../../words";
import { useProfilesPanel } from "./workbench_browser_profiles";
import { type WorkbenchArea, areaHead, cardHead, panelTool, previewList, savedProfileName, statusPill } from "./workbench_kit";

type BrowserRow = Wire.OpenBrowserStatus | Wire.BrowserLaunchWindowsStatus;

const TAB_PREVIEW = 4;
const WINDOW_NOTES = {
  no_endpoint: "It isn't open to agents, so its windows can't be listed.",
  unsupported_browser: "This browser can't list its windows.",
  automation_denied: "Allow browser automation to list the windows in this browser.",
  session_in_use: "Another tool is driving it right now, so its windows can't be listed.",
};
const HOMES = {
  detached: "Runs in the background",
  tmux: "Runs in a tmux session",
  tuios: "Runs in a tuios pane",
  zellij: "Runs in a Zellij session",
};
// A profile in the same words in both shapes below: a saved one by its name, the browser's own, or one made for a single launch.
function profileText(folder: string | null) {
  const saved = folder && savedProfileName(folder);
  return !folder ? "Your everyday profile" : (saved ?? "A throwaway profile");
}

// The command answers in two shapes: launches StackOps tracks, or (with "All") every browser process it can find.
function describe(row: BrowserRow) {
  if ("launch" in row) {
    const { launch } = row;
    return {
      browser: launch.browser,
      profile: profileText(launch.profile_path),
      port: launch.port,
      address: `http://${launch.host === "0.0.0.0" ? "127.0.0.1" : launch.host}:${launch.port}`,
      tracked: true,
      healthy: row.state === "running",
      home: HOMES[launch.windows?.multiplexer ?? "detached"],
      shared: launch.relay_expected,
      folder: launch.profile_path,
      started: launch.process_created_at,
      windows: row.browser_windows,
    };
  }
  const own = row.browser.debugging_port;
  // A browser shared on the network is closed by its public port, not its own. This shape carries the public one only at the end of the launch id
  // ("…-p9331"). Leave Close out when the public port is unknown.
  const port = row.launch_id ? Number(row.launch_id.match(/-p(\d+)$/)?.[1]) || null : own;
  return {
    browser: row.browser.browser,
    profile: profileText(row.browser.profile_path),
    port,
    address: own ? `http://127.0.0.1:${own}` : null,
    tracked: row.launch_id !== null,
    healthy: true,
    home: row.runtime ? HOMES[row.runtime] : "Opened outside StackOps",
    shared: own !== null && port !== own,
    folder: row.browser.profile_path,
    started: row.browser.started_at,
    windows: row.browser_windows,
  };
}

function tabList(windows: BrowserRow["browser_windows"]) {
  if (!Array.isArray(windows)) return <p className="wb-note">{WINDOW_NOTES[windows.reason]}</p>;
  const tabs = windows.flatMap(window => window.tabs);
  if (tabs.length === 0) return <p className="wb-note">No pages are open in it.</p>;
  const line = (tab: Wire.BrowserAppTab) => {
    const site = /^https?:/.test(tab.url) && URL.canParse(tab.url) ? new URL(tab.url).host.replace(/^www\./, "") : "";
    return (
      <li title={tab.url}>
        <span className="wb-page-title">{tab.title || tab.url}</span>
        {site && <span className="dim">{site}</span>}
      </li>
    );
  };
  return (
    <div className="wb-pages">
      <span className="stat-label">{`${plural(windows.length, "window")} · ${plural(tabs.length, "page")} open`}</span>
      {previewList(tabs, TAB_PREVIEW, line)}
    </div>
  );
}

export function BrowserArea({ context: { tools }, setStatus, failStatus }: WorkbenchArea) {
  const [tracked, setTracked] = useState(0);

  function card(item: ReturnType<typeof describe>) {
    const close =
      item.tracked &&
      item.port &&
      button({
        label: "Close",
        glyph: "stop",
        small: true,
        onclick: () => tools.open("agents browser close", { preset: { browser: item.browser, port: String(item.port) } }),
      });
    return (
      <article className="wb-card lit">
        {cardHead(
          avatar(item.profile, 44),
          item.profile,
          humanize(item.browser),
          item.healthy ? statusPill("Running", "good", "check") : statusPill("Needs attention", "warn", "alert"),
        )}
        <div className="wb-address">
          <span className="stat-label">Agents connect at</span>
          {item.address ? copyChip(item.address) : <span className="dim">Not open to agents</span>}
        </div>
        {item.healthy ? (
          tabList(item.windows)
        ) : (
          <p className="wb-note">It has stopped or lost part of its connection. Close it here, then open it again.</p>
        )}
        <footer>
          <span
            className="dim"
            title={item.folder ? tildify(item.folder, state.boot.home) : undefined}
          >{`${item.home} · opened ${relativeTime(item.started)}${item.shared ? " · shared on your network" : ""}`}</span>
          {close}
        </footer>
      </article>
    );
  }

  const panel = useLivePanel<BrowserRow[]>({
    title: "Open right now",
    path: "agents browser status",
    extra: ["--json"],
    skeletonShape: "card",
    tunable: false,
    surface: { all_browsers: "Also browsers I opened myself" },
    onFail: failStatus,
    // Closing them all is offered once there is more than one to close; a single browser has its own Close.
    actions:
      tracked > 1 &&
      panelTool(tools, "agents browser batch-close", { label: "Close all", glyph: "stop" }),
    render: (data, { setCount }) => {
      const items = (Array.isArray(data) ? data : []).map(describe);
      const tracked = items.filter(item => item.tracked).length;
      setTracked(tracked);
      setCount(
        items.length === 0
          ? ""
          : items.length === tracked
            ? plural(items.length, "browser")
            : `${plural(items.length, "browser")} · ${tracked} opened for agents`,
      );
      setStatus(tracked ? `${tracked} open` : "None open", tracked ? "good" : "");
      if (items.length === 0)
        return notice({
          glyph: "browser",
          title: "No browser is open for agents",
          body: "Open one and an agent can visit pages, click, fill in forms and read what is on screen.",
        });
      return <div className="card-grid wide">{items.map(card)}</div>;
    },
  });

  const profiles = useProfilesPanel({ tools });

  const element = (
    <div className="wb-area">
      {areaHead({
        lede: "A real browser for an agent to work in, with its own profile, so your everyday browsing stays separate.",
        actions: [
          toolButton(tools, "agents browser install", { label: "Set up browser tools", glyph: "download" }),
          toolButton(tools, "agents browser launch", { label: "Open a browser", glyph: "plus", tone: "primary" }),
        ],
      })}
      {panel.view}
      {profiles.view}
    </div>
  );
  return element;
}
